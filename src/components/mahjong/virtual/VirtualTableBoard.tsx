import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bot,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Flag,
  Gauge,
  Layers,
  MessageCircle,
  Pause,
  Play,
  Send,
  Smile,
  Sparkles,
  Tag,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BotSpeedMode } from '../../../hooks/useLocalVirtualMahjongRoom';
import {
  WIND_BY_ID,
  getMahjongVariantShortLabel,
  getScoreUnitLabel,
} from '../../../lib/mahjong';
import {
  computeWaitingTiles,
  formatVirtualTileLabel,
  formatVirtualTileShortIndex,
  hasBotSeats,
  isStandardTileCode,
  sortVirtualTiles,
  type VirtualChatMessage,
  type VirtualEmoteEvent,
} from '../../../lib/mahjong/virtual';
import type {
  MahjongSeatIndex,
  MahjongTileCode,
  VirtualClaimType,
  VirtualClientViewState,
  VirtualSeatPublicView,
  VirtualTableActionEvent,
  VirtualTableActionKind,
  VirtualTile,
  VirtualTileCode,
} from '../../../types';
import { MahjongTile } from './MahjongTile';
import { VirtualActionBar } from './VirtualActionBar';
import { VirtualChatPanel } from './VirtualChatPanel';
import { VirtualDiscardTrackerModal } from './VirtualDiscardTrackerModal';

const QUICK_EMOTES = ['👍', '🔥', '😂', '😱', '👏', '🀄', '🙏', '💀'] as const;
const SHOW_INDEX_STORAGE_KEY = 'matchup_mahjong_show_index_v1';

const CALLOUT_META: Partial<
  Record<
    VirtualTableActionKind,
    { zh: string; label: string; badgeCls: string }
  >
> = {
  pong: {
    zh: '碰',
    label: 'PONG',
    badgeCls:
      'border-emerald-300/70 bg-gradient-to-r from-emerald-600/95 to-teal-700/95 text-white',
  },
  chow: {
    zh: '吃',
    label: 'CHOW',
    badgeCls:
      'border-teal-300/70 bg-gradient-to-r from-teal-600/95 to-cyan-700/95 text-white',
  },
  kong: {
    zh: '杠',
    label: 'KONG',
    badgeCls:
      'border-sky-300/70 bg-gradient-to-r from-sky-600/95 to-blue-700/95 text-white',
  },
  concealed_kong: {
    zh: '暗杠',
    label: 'CONCEALED KONG',
    badgeCls:
      'border-indigo-300/70 bg-gradient-to-r from-indigo-600/95 to-sky-700/95 text-white',
  },
  added_kong: {
    zh: '加杠',
    label: 'ADDED KONG',
    badgeCls:
      'border-sky-300/70 bg-gradient-to-r from-sky-600/95 to-indigo-700/95 text-white',
  },
  flower: {
    zh: '花',
    label: 'FLOWER',
    badgeCls:
      'border-rose-300/70 bg-gradient-to-r from-rose-600/95 to-pink-700/95 text-white',
  },
  hu: {
    zh: '胡',
    label: 'HU!',
    badgeCls:
      'border-amber-200 bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950',
  },
  self_draw_hu: {
    zh: '自摸',
    label: 'SELF-DRAW HU!',
    badgeCls:
      'border-amber-200 bg-gradient-to-r from-amber-300 via-emerald-400 to-teal-400 text-slate-950',
  },
  rob_kong: {
    zh: '抢杠',
    label: 'ROB KONG!',
    badgeCls:
      'border-amber-200 bg-gradient-to-r from-rose-500 via-amber-400 to-orange-500 text-slate-950',
  },
};

function readInitialShowIndex(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SHOW_INDEX_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function isWideLandscapeViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(min-width: 1280px) and (orientation: landscape)')
    .matches;
}

function OpponentSeatPanel({
  seat,
  directionTag,
  isTurn,
  isSpectatorInteractive,
  showIndex,
  activeRadarCode,
  compactMobile = false,
  onFocusSeat,
  onHoverTile,
  onPinTile,
}: {
  seat: VirtualSeatPublicView;
  directionTag: string;
  isTurn: boolean;
  isSpectatorInteractive: boolean;
  showIndex: boolean;
  activeRadarCode: VirtualTileCode | null;
  compactMobile?: boolean;
  onFocusSeat?: () => void;
  onHoverTile: (code: VirtualTileCode | null) => void;
  onPinTile: (code: VirtualTileCode) => void;
}) {
  const wind = WIND_BY_ID[seat.seatWind];
  const player = seat.player;
  const isBot = Boolean(player?.isBot);

  return (
    <div
      onClick={isSpectatorInteractive ? onFocusSeat : undefined}
      role={isSpectatorInteractive ? 'button' : undefined}
      tabIndex={isSpectatorInteractive ? 0 : undefined}
      onKeyDown={
        isSpectatorInteractive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') onFocusSeat?.();
            }
          : undefined
      }
      className={`rounded-xl border text-white transition ${
        compactMobile ? 'px-2 py-1.5' : 'px-2.5 py-2'
      } ${
        isTurn
          ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_18px_rgba(251,191,36,0.32)]'
          : 'border-white/15 bg-slate-950/65'
      } ${
        isSpectatorInteractive ? 'cursor-pointer hover:border-emerald-400/60' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1">
          <span
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
              seat.isDealer
                ? 'bg-amber-400 text-slate-950'
                : 'bg-emerald-500/25 text-emerald-200'
            }`}
          >
            {wind.zh}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1">
              <span className="truncate text-[11px] font-extrabold sm:text-xs">
                {player?.displayName ?? `Seat ${seat.seatIndex + 1}`}
              </span>
              {seat.isDealer && (
                <Crown className="h-3 w-3 shrink-0 text-amber-400" />
              )}
              {isBot && !compactMobile && (
                <Bot className="h-3 w-3 shrink-0 text-sky-300" />
              )}
            </div>
            {!compactMobile && (
              <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-200/65">
                {directionTag} · {seat.handCount} tiles
              </div>
            )}
          </div>
          {player && !player.connected && !isBot && (
            <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">
              Off
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end leading-tight">
          <span className="text-[11px] font-black tabular-nums sm:text-xs">
            {seat.score}
          </span>
          <span
            className={`text-[9px] font-bold tabular-nums sm:text-[10px] ${
              seat.netPoints > 0
                ? 'text-emerald-300'
                : seat.netPoints < 0
                ? 'text-rose-300'
                : 'text-slate-400'
            }`}
          >
            {seat.netPoints > 0 ? `+${seat.netPoints}` : seat.netPoints}
          </span>
        </div>
      </div>

      {compactMobile && (
        <div className="mt-1 flex items-center justify-between text-[9px] font-bold text-emerald-200/75">
          <span>{directionTag}</span>
          <span>
            {seat.handCount}t
            {seat.melds.length > 0 ? ` · ${seat.melds.length}m` : ''}
            {seat.bonuses.length > 0 ? ` · ${seat.bonuses.length}🌸` : ''}
          </span>
        </div>
      )}

      {/* Desktop / Expanded Melds, Flowers & Hand Backs / Open Hand */}
      {!compactMobile && (
        <>
          {(seat.melds.length > 0 || seat.bonuses.length > 0) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {seat.melds.map((m, idx) => (
                <div
                  key={idx}
                  className="mj-meld-pop flex items-center gap-0.5 rounded bg-black/35 p-0.5"
                >
                  {m.tiles.map((t, ti) => {
                    const hiddenTile =
                      m.concealed && !seat.hand && (ti === 0 || ti === 3);
                    return (
                      <MahjongTile
                        key={t.uid}
                        code={t.code}
                        size="xs"
                        faceDown={hiddenTile}
                        showIndex={showIndex}
                        matched={
                          !hiddenTile &&
                          activeRadarCode !== null &&
                          t.code === activeRadarCode
                        }
                        onMouseEnter={
                          hiddenTile ? undefined : () => onHoverTile(t.code)
                        }
                        onMouseLeave={
                          hiddenTile ? undefined : () => onHoverTile(null)
                        }
                        onClick={
                          hiddenTile ? undefined : () => onPinTile(t.code)
                        }
                      />
                    );
                  })}
                </div>
              ))}
              {seat.bonuses.length > 0 && (
                <div className="flex items-center gap-0.5 rounded bg-rose-950/45 p-0.5">
                  {seat.bonuses.map((b) => (
                    <MahjongTile
                      key={b.uid}
                      code={b.code}
                      size="xs"
                      showIndex={showIndex}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {seat.hand ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-0.5">
              {sortVirtualTiles(seat.hand).map((t) => (
                <MahjongTile
                  key={t.uid}
                  code={t.code}
                  size="xs"
                  showIndex={showIndex}
                  matched={
                    activeRadarCode !== null && t.code === activeRadarCode
                  }
                  onMouseEnter={() => onHoverTile(t.code)}
                  onMouseLeave={() => onHoverTile(null)}
                  onClick={() => onPinTile(t.code)}
                />
              ))}
            </div>
          ) : (
            <div className="mt-1.5 flex items-center gap-0.5">
              {Array.from({ length: Math.min(seat.handCount, 14) }).map(
                (_, idx) => (
                  <div
                    key={idx}
                    className="h-4 w-2.5 rounded-[2px] border border-emerald-950 bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-2xs"
                  />
                )
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DiscardPond({
  label,
  subLabel,
  discards,
  seatIndex,
  lastDiscardSeat,
  lastDiscardIndex,
  showIndex,
  isTurn,
  activeRadarCode,
  onHoverTile,
  onPinTile,
}: {
  label: string;
  subLabel?: string;
  discards: VirtualTile[];
  seatIndex: MahjongSeatIndex;
  lastDiscardSeat: MahjongSeatIndex | null;
  lastDiscardIndex: number | null;
  showIndex: boolean;
  isTurn: boolean;
  activeRadarCode: VirtualTileCode | null;
  onHoverTile: (code: VirtualTileCode | null) => void;
  onPinTile: (code: VirtualTileCode) => void;
}) {
  return (
    <div
      className={`flex min-h-[86px] flex-col rounded-xl border p-1.5 transition sm:min-h-[104px] sm:p-2 ${
        isTurn
          ? 'border-amber-400/55 bg-emerald-950/60 shadow-[inset_0_0_18px_rgba(251,191,36,0.08)]'
          : 'border-white/12 bg-emerald-950/40'
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-1 text-[9px] font-extrabold uppercase tracking-wider text-emerald-200/80 sm:text-[10px]">
        <span className="truncate">
          {label}
          {subLabel && (
            <span className="ml-1 font-bold text-emerald-300/60">
              {subLabel}
            </span>
          )}
        </span>
        <span className="shrink-0 tabular-nums text-emerald-300/75">
          {discards.length}
        </span>
      </div>
      {discards.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-[10px] font-semibold text-emerald-200/35">
          No discards yet
        </div>
      ) : (
        <div className="flex flex-wrap content-start gap-1">
          {discards.map((t, idx) => {
            const isLatest =
              lastDiscardSeat === seatIndex && lastDiscardIndex === idx;
            const isMatched =
              !isLatest &&
              activeRadarCode !== null &&
              t.code === activeRadarCode;
            return (
              <MahjongTile
                key={t.uid}
                code={t.code}
                size="discard"
                showIndex={showIndex}
                isLatestDiscard={isLatest}
                matched={isMatched}
                onMouseEnter={() => onHoverTile(t.code)}
                onMouseLeave={() => onHoverTile(null)}
                onClick={() => onPinTile(t.code)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export function VirtualTableBoard({
  state,
  currentUid,
  muted,
  recentEmotes,
  chatMessages = [],
  practiceMode = false,
  botSpeed,
  onCycleBotSpeed,
  peekBotHands = false,
  onTogglePeekBotHands,
  onToggleMute,
  onLeaveRoom,
  onCopyCode,
  onToggleSpectatorOpenHands,
  onTogglePauseTimer,
  onEndSession,
  onDiscard,
  onSelfDrawHu,
  onConcealedKong,
  onAddedKong,
  onClaim,
  onSendEmote,
  onSendChat,
}: {
  state: VirtualClientViewState;
  currentUid: string;
  muted: boolean;
  recentEmotes: VirtualEmoteEvent[];
  chatMessages?: VirtualChatMessage[];
  practiceMode?: boolean;
  botSpeed?: BotSpeedMode;
  onCycleBotSpeed?: () => void;
  peekBotHands?: boolean;
  onTogglePeekBotHands?: () => void;
  onToggleMute: () => void;
  onLeaveRoom: () => void;
  onCopyCode: () => void;
  onToggleSpectatorOpenHands: (openHands: boolean) => void;
  onTogglePauseTimer: () => void;
  onEndSession: () => void;
  onDiscard: (tileUid: number) => void;
  onSelfDrawHu: () => void;
  onConcealedKong: (code: MahjongTileCode) => void;
  onAddedKong: (code: MahjongTileCode) => void;
  onClaim: (
    claimType: VirtualClaimType,
    chowTileUids?: [number, number]
  ) => void;
  onSendEmote: (emoji: string) => void;
  onSendChat?: (text: string) => void;
}) {
  const [focusedSpectatorSeat, setFocusedSpectatorSeat] =
    useState<MahjongSeatIndex>(0);
  const [selectedTileUid, setSelectedTileUid] = useState<number | null>(null);
  const [showIndex, setShowIndex] = useState<boolean>(readInitialShowIndex);
  const [autoSort, setAutoSort] = useState(true);
  const [customOrderUids, setCustomOrderUids] = useState<number[]>([]);
  const [showEmotePicker, setShowEmotePicker] = useState(false);
  const [showTileTracker, setShowTileTracker] = useState(false);
  const [chatOpen, setChatOpen] = useState<boolean>(
    () => !practiceMode && isWideLandscapeViewport()
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatToast, setChatToast] = useState<VirtualChatMessage | null>(null);
  const [hoveredTileCode, setHoveredTileCode] =
    useState<VirtualTileCode | null>(null);
  const [pinnedRadarCode, setPinnedRadarCode] =
    useState<VirtualTileCode | null>(null);
  const [activeCallout, setActiveCallout] =
    useState<VirtualTableActionEvent | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lastCalloutIdRef = useRef<string | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(
    chatMessages.length > 0 ? chatMessages[chatMessages.length - 1].id : null
  );

  const isHost = currentUid === state.hostId;
  const isSpectator = state.viewerRole === 'spectator';
  const isBotTable = practiceMode || hasBotSeats(state);

  const bottomSeatIdx: MahjongSeatIndex =
    state.viewerSeat !== null ? state.viewerSeat : focusedSpectatorSeat;
  const rightSeatIdx = ((bottomSeatIdx + 1) % 4) as MahjongSeatIndex;
  const topSeatIdx = ((bottomSeatIdx + 2) % 4) as MahjongSeatIndex;
  const leftSeatIdx = ((bottomSeatIdx + 3) % 4) as MahjongSeatIndex;

  const bottomSeat = state.seats[bottomSeatIdx];
  const rightSeat = state.seats[rightSeatIdx];
  const topSeat = state.seats[topSeatIdx];
  const leftSeat = state.seats[leftSeatIdx];

  const isMyTurnToDiscard =
    !isSpectator &&
    state.status === 'playing' &&
    state.turnPhase === 'awaiting_action' &&
    state.turnSeat === state.viewerSeat;

  // Persist showIndex preference
  function toggleShowIndex() {
    setShowIndex((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_INDEX_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  useEffect(() => {
    if (!isMyTurnToDiscard) {
      setSelectedTileUid(null);
    }
  }, [isMyTurnToDiscard, state.version]);

  useEffect(() => {
    if (!state.phaseDeadlineAt || state.timerPaused) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [state.phaseDeadlineAt, state.timerPaused]);

  // Trigger dramatic callout stamp whenever lastActionEvent changes to a call/win/flower
  useEffect(() => {
    const evt = state.lastActionEvent ?? null;
    if (!evt || evt.id === lastCalloutIdRef.current) return;
    lastCalloutIdRef.current = evt.id;
    if (!CALLOUT_META[evt.kind]) return;

    setActiveCallout(evt);
    const id = window.setTimeout(() => {
      setActiveCallout((prev) => (prev?.id === evt.id ? null : prev));
    }, 1500);
    return () => window.clearTimeout(id);
  }, [state.lastActionEvent]);

  // Track unread chat messages and show brief preview bubble when chat is collapsed
  useEffect(() => {
    if (chatOpen) {
      setUnreadChatCount(0);
      setChatToast(null);
      if (chatMessages.length > 0) {
        lastSeenChatIdRef.current = chatMessages[chatMessages.length - 1].id;
      }
      return;
    }
    if (chatMessages.length === 0) return;
    const latest = chatMessages[chatMessages.length - 1];
    if (latest.id === lastSeenChatIdRef.current) return;
    lastSeenChatIdRef.current = latest.id;

    if (latest.uid !== currentUid) {
      setUnreadChatCount((c) => Math.min(99, c + 1));
      setChatToast(latest);
      const id = window.setTimeout(() => {
        setChatToast((prev) => (prev?.id === latest.id ? null : prev));
      }, 3800);
      return () => window.clearTimeout(id);
    }
  }, [chatMessages, chatOpen, currentUid]);

  // Keyboard shortcuts on desktop: Enter confirms selected discard, Escape clears selection/overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTileUid(null);
        setPinnedRadarCode(null);
        setShowTileTracker(false);
        setShowEmotePicker(false);
        if (!isWideLandscapeViewport()) {
          setChatOpen(false);
        }
        return;
      }
      if (
        e.key === 'Enter' &&
        isMyTurnToDiscard &&
        selectedTileUid !== null &&
        !showTileTracker &&
        !(e.target instanceof HTMLButtonElement) &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        onDiscard(selectedTileUid);
        setSelectedTileUid(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMyTurnToDiscard, selectedTileUid, showTileTracker, onDiscard]);

  const turnRemainingSec =
    state.phaseDeadlineAt && !state.timerPaused
      ? Math.max(0, Math.ceil((state.phaseDeadlineAt - nowMs) / 1000))
      : null;

  // Displayed bottom hand (separating newly drawn tile on the right!)
  const displayedBottomHand = useMemo(() => {
    const raw = bottomSeat.hand;
    if (!raw) return null;

    const drawn =
      bottomSeat.drawnTileUid !== null
        ? raw.find((t) => t.uid === bottomSeat.drawnTileUid) ?? null
        : null;
    const rest = drawn ? raw.filter((t) => t.uid !== drawn.uid) : [...raw];

    let orderedRest: VirtualTile[];
    if (autoSort) {
      orderedRest = sortVirtualTiles(rest);
    } else {
      const orderPos = new Map(customOrderUids.map((uid, i) => [uid, i]));
      orderedRest = [...rest].sort(
        (a, b) =>
          (orderPos.get(a.uid) ?? 999) - (orderPos.get(b.uid) ?? 999)
      );
    }

    return drawn ? [...orderedRest, drawn] : orderedRest;
  }, [bottomSeat.hand, bottomSeat.drawnTileUid, autoSort, customOrderUids]);

  // Honest visible tile counter (discards + exposed melds + your own hand)
  const seenTileCounts = useMemo(() => {
    const counts = new Map<VirtualTileCode, number>();
    const bump = (code: VirtualTileCode) => {
      counts.set(code, (counts.get(code) ?? 0) + 1);
    };

    for (const s of state.seats) {
      for (const d of s.discards) bump(d.code);
      for (const m of s.melds) {
        if (m.concealed && !s.hand) continue;
        for (const t of m.tiles) bump(t.code);
      }
    }
    if (bottomSeat.hand) {
      for (const t of bottomSeat.hand) bump(t.code);
    }
    return counts;
  }, [state.seats, bottomSeat.hand]);

  const selectedHandTile = useMemo(() => {
    if (selectedTileUid === null || !bottomSeat.hand) return null;
    return bottomSeat.hand.find((t) => t.uid === selectedTileUid) ?? null;
  }, [selectedTileUid, bottomSeat.hand]);

  // Active tile code for Matching-Tile Radar (hover > selected hand tile > pinned discard/tracker)
  const activeRadarCode: VirtualTileCode | null =
    hoveredTileCode ?? selectedHandTile?.code ?? pinnedRadarCode;

  const activeRadarStats = useMemo(() => {
    if (!activeRadarCode || !isStandardTileCode(activeRadarCode)) return null;
    const seen = seenTileCounts.get(activeRadarCode) ?? 0;
    const left = Math.max(0, 4 - seen);
    return {
      code: activeRadarCode,
      short: formatVirtualTileShortIndex(activeRadarCode),
      zh: formatVirtualTileLabel(activeRadarCode),
      seen,
      left,
    };
  }, [activeRadarCode, seenTileCounts]);

  // Tenpai / Waiting tiles when bottom player has 13 - 3*melds tiles
  const waitingTiles = useMemo(() => {
    if (!bottomSeat.hand || state.status !== 'playing') return [];
    const expected = 13 - bottomSeat.melds.length * 3;
    if (bottomSeat.hand.length !== expected) return [];
    return computeWaitingTiles({
      concealedTiles: bottomSeat.hand,
      exposedMelds: bottomSeat.melds,
      bonuses: bottomSeat.bonuses,
      config: state.config,
      seatWind: bottomSeat.seatWind,
      tableWind: state.tableWind,
    });
  }, [
    bottomSeat.hand,
    bottomSeat.melds,
    bottomSeat.bonuses,
    bottomSeat.seatWind,
    state.config,
    state.tableWind,
    state.status,
  ]);

  // Post-Discard Tenpai Preview when selecting a tile on your 14-tile turn!
  const postDiscardWaitingTiles = useMemo(() => {
    if (
      !isMyTurnToDiscard ||
      selectedTileUid === null ||
      !bottomSeat.hand ||
      state.status !== 'playing'
    ) {
      return [];
    }
    const remaining = bottomSeat.hand.filter((t) => t.uid !== selectedTileUid);
    const expected = 13 - bottomSeat.melds.length * 3;
    if (remaining.length !== expected) return [];
    return computeWaitingTiles({
      concealedTiles: remaining,
      exposedMelds: bottomSeat.melds,
      bonuses: bottomSeat.bonuses,
      config: state.config,
      seatWind: bottomSeat.seatWind,
      tableWind: state.tableWind,
    });
  }, [
    isMyTurnToDiscard,
    selectedTileUid,
    bottomSeat.hand,
    bottomSeat.melds,
    bottomSeat.bonuses,
    bottomSeat.seatWind,
    state.config,
    state.tableWind,
    state.status,
  ]);

  function handleTileTap(tile: VirtualTile) {
    if (!isMyTurnToDiscard) {
      handlePinRadarTile(tile.code);
      return;
    }
    if (selectedTileUid === tile.uid) {
      onDiscard(tile.uid);
      setSelectedTileUid(null);
    } else {
      setSelectedTileUid(tile.uid);
    }
  }

  function handlePinRadarTile(code: VirtualTileCode) {
    setPinnedRadarCode((prev) => (prev === code ? null : code));
  }

  function handleSortClick() {
    setAutoSort(true);
    if (bottomSeat.hand) {
      setCustomOrderUids(sortVirtualTiles(bottomSeat.hand).map((t) => t.uid));
    }
  }

  const unit = getScoreUnitLabel(state.config.variant);
  const tableWindMeta = WIND_BY_ID[state.tableWind];
  const lastDiscardSeat = state.lastDiscard?.seat ?? null;
  const lastDiscardIndex = state.lastDiscard?.discardIndex ?? null;
  const lastDiscardActorName =
    lastDiscardSeat !== null
      ? state.seats[lastDiscardSeat].player?.displayName ??
        `Seat ${lastDiscardSeat + 1}`
      : null;

  const claimTile =
    state.turnPhase === 'rob_kong_window'
      ? state.pendingRobKong?.tile ?? null
      : state.lastDiscard?.tile ?? null;
  const claimSourceSeat =
    state.turnPhase === 'rob_kong_window'
      ? state.pendingRobKong?.kongSeat ?? null
      : state.lastDiscard?.seat ?? null;
  const claimSourceName =
    claimSourceSeat !== null
      ? state.seats[claimSourceSeat].player?.displayName ??
        `Seat ${claimSourceSeat + 1}`
      : null;

  const showInstantToast =
    state.lastInstantNotice &&
    nowMs - state.lastInstantNotice.createdAt < 4500;

  const opponentsHavePublicCards = [leftSeat, topSeat, rightSeat].some(
    (s) => s.melds.length > 0 || s.bonuses.length > 0 || Boolean(s.hand)
  );

  const botSpeedLabel =
    botSpeed === 'fast' ? '2×' : botSpeed === 'slow' ? 'Slow' : '1×';

  const activeTenpaiList =
    postDiscardWaitingTiles.length > 0 ? postDiscardWaitingTiles : waitingTiles;
  const isPostDiscardPreview = postDiscardWaitingTiles.length > 0;

  const calloutMeta = activeCallout ? CALLOUT_META[activeCallout.kind] : null;

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)] text-white">
      {/* Top HUD Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 bg-slate-950/75 px-2 py-1.5 backdrop-blur-md sm:px-4 sm:py-2">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave table"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {practiceMode ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-sky-200 sm:text-[11px]">
              <Bot className="h-3.5 w-3.5" />
              <span>Practice</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onCopyCode}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-black tracking-wider text-amber-200 hover:bg-amber-500/25"
              title="Copy room code"
            >
              <span>{state.roomCode}</span>
              <Copy className="h-3 w-3" />
            </button>
          )}

          {isBotTable && !practiceMode && (
            <span className="hidden items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2 py-1 text-[10px] font-black text-sky-200 sm:inline-flex">
              <Bot className="h-3 w-3" />
              Bot Table
            </span>
          )}

          <span className="hidden rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-emerald-200 md:inline-flex">
            {getMahjongVariantShortLabel(state.config.variant)} ·{' '}
            {state.config.minScore === 0
              ? 'Chicken'
              : `Min ${state.config.minScore} ${unit}`}{' '}
            ·{' '}
            {state.config.maxCap > 0 ? `Cap ${state.config.maxCap}` : 'No Cap'}
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Practice Bot Speed & Peek Controls */}
          {practiceMode && onCycleBotSpeed && (
            <button
              type="button"
              onClick={onCycleBotSpeed}
              title="Cycle bot speed (1× / 2× / Slow)"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 text-[11px] font-black text-amber-200 transition hover:bg-amber-500/25"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{botSpeedLabel}</span>
            </button>
          )}

          {practiceMode && onTogglePeekBotHands && (
            <button
              type="button"
              onClick={onTogglePeekBotHands}
              title={
                peekBotHands
                  ? 'Hide bots hands'
                  : 'Peek at bots concealed hands (practice debug)'
              }
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                peekBotHands
                  ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {peekBotHands ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Peek</span>
            </button>
          )}

          {/* Online Spectator Indicator / Host Toggle */}
          {!practiceMode &&
            (isHost ? (
              <button
                type="button"
                onClick={() =>
                  onToggleSpectatorOpenHands(!state.spectatorOpenHands)
                }
                title={
                  state.spectatorOpenHands
                    ? 'Spectators can see all hands (click to hide)'
                    : 'Spectators see public table only (click to open hands)'
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                  state.spectatorOpenHands
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {state.spectatorOpenHands ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {state.spectatorOpenHands ? 'Open' : 'Hidden'}
                </span>
                <span className="tabular-nums text-[10px] opacity-80">
                  ({state.spectators.length})
                </span>
              </button>
            ) : (
              <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 text-[11px] font-bold text-slate-200">
                <Users className="h-3.5 w-3.5 text-emerald-300" />
                <span>{state.spectators.length}</span>
                {isSpectator && (
                  <span className="rounded bg-emerald-500/25 px-1 text-[9px] font-black text-emerald-200">
                    {state.spectatorOpenHands ? 'OPEN' : 'SPEC'}
                  </span>
                )}
              </span>
            ))}

          {/* Live Tile Counter Button */}
          <button
            type="button"
            onClick={() => setShowTileTracker(true)}
            title="Live Tile Counter (remaining unseen copies)"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 text-[11px] font-extrabold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tiles</span>
          </button>

          {/* Toggle English Tile Indices (now works on ALL tiles including discards!) */}
          <button
            type="button"
            onClick={toggleShowIndex}
            title="Toggle tile index labels (1W, 7D, 8B, E) on all tiles"
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
              showIndex
                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                : 'border-white/15 bg-white/10 text-slate-300 hover:bg-white/20'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Labels</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-300" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
            )}
          </button>

          {onSendChat && !practiceMode && (
            <button
              type="button"
              onClick={() => setChatOpen((prev) => !prev)}
              title={chatOpen ? 'Hide room chat' : 'Open room chat'}
              className={`relative inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                chatOpen
                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                  : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Chat</span>
              {unreadChatCount > 0 && !chatOpen && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white shadow">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowEmotePicker((p) => !p)}
              title="Quick Emotes"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-amber-200 hover:bg-white/20"
            >
              <Smile className="h-3.5 w-3.5" />
            </button>
            {showEmotePicker && (
              <div className="absolute right-0 top-10 z-40 flex gap-1 rounded-2xl border border-white/20 bg-slate-950/95 p-1.5 shadow-2xl">
                {QUICK_EMOTES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onSendEmote(emoji);
                      setShowEmotePicker(false);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-base hover:bg-white/15"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          {isHost && (
            <>
              <button
                type="button"
                onClick={onTogglePauseTimer}
                title={state.timerPaused ? 'Resume game' : 'Pause game'}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  state.timerPaused
                    ? 'border-amber-400/50 bg-amber-500/25 text-amber-200'
                    : 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {state.timerPaused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onEndSession}
                title={
                  isBotTable
                    ? 'End Practice Session'
                    : 'End Session & Save to Leaderboard'
                }
                className="flex h-8 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 text-[11px] font-extrabold text-rose-200 hover:bg-rose-500/30"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">End</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Dramatic Callout Stamp Overlay (Pong / Chow / Kong / Hu / Flower) */}
      {activeCallout && calloutMeta && (
        <div className="pointer-events-none fixed inset-x-0 top-1/3 z-40 flex justify-center px-4">
          <div
            key={activeCallout.id}
            className={`mj-callout-pop flex items-center gap-3 rounded-2xl border-2 px-5 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.6)] backdrop-blur-md ${calloutMeta.badgeCls}`}
          >
            <span className="text-3xl font-black leading-none tracking-tight sm:text-4xl">
              {calloutMeta.zh}
            </span>
            <div className="leading-tight">
              <div className="text-xs font-black uppercase tracking-widest opacity-90 sm:text-sm">
                {calloutMeta.label}
              </div>
              <div className="max-w-[10rem] truncate text-xs font-bold opacity-85">
                {activeCallout.actorName}
              </div>
            </div>
            {activeCallout.tileCode && (
              <MahjongTile
                code={activeCallout.tileCode}
                size="sm"
                showIndex={showIndex}
              />
            )}
          </div>
        </div>
      )}

      {/* Floating Instant Bonus Payout & Emote Toasts */}
      <div className="pointer-events-none fixed left-1/2 top-14 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {showInstantToast && state.lastInstantNotice && (
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/92 px-4 py-1.5 text-xs font-black text-amber-200 shadow-2xl backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>
              {state.lastInstantNotice.receiverName} ·{' '}
              {state.lastInstantNotice.label} (+
              {
                state.lastInstantNotice.deltas[
                  state.lastInstantNotice.receiverSeat
                ]
              }
              )
            </span>
          </div>
        )}
        {recentEmotes.map((em) => (
          <div
            key={`${em.uid}-${em.sentAt}`}
            className="mj-emote-float inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/88 px-3 py-1 text-xs font-bold text-white shadow-lg"
          >
            <span className="text-base">{em.emoji}</span>
            <span className="max-w-[8rem] truncate">{em.displayName}</span>
          </div>
        ))}
        {chatToast && !chatOpen && (
          <div className="mj-emote-float inline-flex max-w-xs items-center gap-1.5 rounded-full border border-emerald-400/40 bg-slate-950/92 px-3.5 py-1.5 text-xs text-white shadow-2xl backdrop-blur-md">
            <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="shrink-0 font-black text-emerald-200">
              {chatToast.displayName}:
            </span>
            <span className="truncate font-medium text-slate-100">
              {chatToast.text}
            </span>
          </div>
        )}
      </div>

      {/* Main Felt Table + Optional Docked Side Chat (Wide Desktop/Laptop) */}
      <div className="relative flex flex-1 min-h-0">
      <main className="relative mx-auto flex min-w-0 w-full max-w-7xl flex-1 flex-col justify-between gap-2 px-2 py-2 sm:gap-2.5 sm:px-3.5 sm:py-2.5">
        {/* ================================================================
            MOBILE LAYOUT (< md): Compact 3-Opponent Strip + Spotlight + 2x2 Ponds
           ================================================================ */}
        <div className="flex flex-col gap-2 md:hidden">
          <div className="grid grid-cols-3 gap-1.5">
            <OpponentSeatPanel
              seat={leftSeat}
              directionTag="← Left"
              isTurn={state.turnSeat === leftSeatIdx}
              isSpectatorInteractive={isSpectator}
              showIndex={showIndex}
              activeRadarCode={activeRadarCode}
              compactMobile
              onFocusSeat={() => setFocusedSpectatorSeat(leftSeatIdx)}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
            <OpponentSeatPanel
              seat={topSeat}
              directionTag="↑ Across"
              isTurn={state.turnSeat === topSeatIdx}
              isSpectatorInteractive={isSpectator}
              showIndex={showIndex}
              activeRadarCode={activeRadarCode}
              compactMobile
              onFocusSeat={() => setFocusedSpectatorSeat(topSeatIdx)}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
            <OpponentSeatPanel
              seat={rightSeat}
              directionTag="→ Right"
              isTurn={state.turnSeat === rightSeatIdx}
              isSpectatorInteractive={isSpectator}
              showIndex={showIndex}
              activeRadarCode={activeRadarCode}
              compactMobile
              onFocusSeat={() => setFocusedSpectatorSeat(rightSeatIdx)}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
          </div>

          {/* Mobile Opponent Exposed Melds / Flowers / Peeked Hands Strip */}
          {opponentsHavePublicCards && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-slate-950/55 p-2">
              {(
                [
                  { seat: leftSeat, tag: '←' },
                  { seat: topSeat, tag: '↑' },
                  { seat: rightSeat, tag: '→' },
                ] as const
              )
                .filter(
                  ({ seat }) =>
                    seat.melds.length > 0 ||
                    seat.bonuses.length > 0 ||
                    Boolean(seat.hand)
                )
                .map(({ seat, tag }) => (
                  <div
                    key={seat.seatIndex}
                    className="flex flex-wrap items-center gap-1"
                  >
                    <span className="mr-0.5 text-[10px] font-black text-emerald-300">
                      {tag} {WIND_BY_ID[seat.seatWind].zh}
                    </span>
                    {seat.melds.map((m, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-0.5 rounded bg-black/35 p-0.5"
                      >
                        {m.tiles.map((t, ti) => {
                          const hidden =
                            m.concealed && !seat.hand && (ti === 0 || ti === 3);
                          return (
                            <MahjongTile
                              key={t.uid}
                              code={t.code}
                              size="xs"
                              faceDown={hidden}
                              showIndex={showIndex}
                              matched={
                                !hidden &&
                                activeRadarCode !== null &&
                                t.code === activeRadarCode
                              }
                              onClick={
                                hidden
                                  ? undefined
                                  : () => handlePinRadarTile(t.code)
                              }
                            />
                          );
                        })}
                      </div>
                    ))}
                    {seat.bonuses.length > 0 && (
                      <div className="flex items-center gap-0.5 rounded bg-rose-950/45 p-0.5">
                        {seat.bonuses.map((b) => (
                          <MahjongTile
                            key={b.uid}
                            code={b.code}
                            size="xs"
                            showIndex={showIndex}
                          />
                        ))}
                      </div>
                    )}
                    {seat.hand && (
                      <div className="flex flex-wrap items-center gap-0.5">
                        {sortVirtualTiles(seat.hand).map((t) => (
                          <MahjongTile
                            key={t.uid}
                            code={t.code}
                            size="xs"
                            showIndex={showIndex}
                            matched={
                              activeRadarCode !== null &&
                              t.code === activeRadarCode
                            }
                            onClick={() => handlePinRadarTile(t.code)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}

          {/* Mobile Center Compass + Large Latest-Discard Spotlight */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/25 bg-slate-950/75 px-3 py-2 shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => setShowTileTracker(true)}
              className="flex items-center gap-2 text-left"
              title="Open live tile counter"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-base font-black text-white shadow">
                {tableWindMeta.zh}
              </span>
              <div className="leading-tight">
                <div className="text-[11px] font-black">
                  R{state.roundNumber} · {tableWindMeta.label}
                  {state.dealerStreak > 0 && (
                    <span className="ml-1 rounded bg-amber-400/25 px-1 text-[9px] text-amber-200">
                      ×{state.dealerStreak}
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-semibold text-emerald-200/85">
                  Wall <strong className="text-white">{state.wallRemaining}</strong>{' '}
                  ·{' '}
                  {state.timerPaused ? (
                    <span className="text-amber-300">PAUSED</span>
                  ) : state.turnPhase === 'rob_kong_window' ? (
                    <span className="text-amber-300">Rob Kong!</span>
                  ) : state.turnPhase === 'claim_window' ? (
                    <span className="text-amber-300">Claim</span>
                  ) : (
                    <span className="text-amber-200">
                      {state.seats[state.turnSeat].player?.displayName ??
                        `S${state.turnSeat + 1}`}
                    </span>
                  )}
                  {turnRemainingSec !== null && !state.timerPaused && (
                    <span
                      className={`ml-1 font-black tabular-nums ${
                        turnRemainingSec <= 5 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      ({turnRemainingSec}s)
                    </span>
                  )}
                </div>
              </div>
            </button>

            {/* Mobile Latest Discard Spotlight */}
            {state.lastDiscard && (
              <button
                type="button"
                onClick={() => handlePinRadarTile(state.lastDiscard!.tile.code)}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-left"
                title="Tap to highlight matching tiles"
              >
                <div className="text-right leading-tight">
                  <div className="text-[9px] font-black uppercase text-amber-300">
                    Last
                  </div>
                  <div className="max-w-[4.5rem] truncate text-[10px] font-bold text-slate-200">
                    {lastDiscardActorName}
                  </div>
                </div>
                <MahjongTile
                  code={state.lastDiscard.tile.code}
                  size="sm"
                  highlighted
                  showIndex={showIndex}
                />
              </button>
            )}
          </div>

          {/* Mobile Matching-Tile Radar Banner */}
          {activeRadarStats && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-400/45 bg-sky-950/75 px-3 py-1.5 text-xs shadow-md">
              <div className="flex items-center gap-2">
                <MahjongTile
                  code={activeRadarStats.code}
                  size="xs"
                  showIndex={showIndex}
                />
                <span className="font-black text-sky-100">
                  {activeRadarStats.zh} ({activeRadarStats.short})
                </span>
                <span className="text-[11px] font-bold text-sky-200/85">
                  {activeRadarStats.seen} seen ·{' '}
                  <strong
                    className={
                      activeRadarStats.left === 0
                        ? 'text-slate-400'
                        : activeRadarStats.left === 1
                        ? 'text-rose-300'
                        : 'text-emerald-300'
                    }
                  >
                    {activeRadarStats.left} left
                  </strong>
                </span>
              </div>
              {pinnedRadarCode && (
                <button
                  type="button"
                  onClick={() => setPinnedRadarCode(null)}
                  className="rounded-lg bg-white/10 p-1 text-slate-200 hover:bg-white/20"
                  aria-label="Clear tile highlight"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Mobile 4-Pond Discards with Directional Badges */}
          <div className="grid grid-cols-2 gap-1.5">
            <DiscardPond
              label={`← ${WIND_BY_ID[leftSeat.seatWind].zh} ${
                leftSeat.player?.displayName ?? 'Left'
              }`}
              discards={leftSeat.discards}
              seatIndex={leftSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === leftSeatIdx}
              activeRadarCode={activeRadarCode}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
            <DiscardPond
              label={`↑ ${WIND_BY_ID[topSeat.seatWind].zh} ${
                topSeat.player?.displayName ?? 'Across'
              }`}
              discards={topSeat.discards}
              seatIndex={topSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === topSeatIdx}
              activeRadarCode={activeRadarCode}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
            <DiscardPond
              label={`↓ ${WIND_BY_ID[bottomSeat.seatWind].zh} ${
                isSpectator
                  ? bottomSeat.player?.displayName ?? 'Focus'
                  : 'You'
              }`}
              discards={bottomSeat.discards}
              seatIndex={bottomSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === bottomSeatIdx}
              activeRadarCode={activeRadarCode}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
            <DiscardPond
              label={`→ ${WIND_BY_ID[rightSeat.seatWind].zh} ${
                rightSeat.player?.displayName ?? 'Right'
              }`}
              discards={rightSeat.discards}
              seatIndex={rightSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === rightSeatIdx}
              activeRadarCode={activeRadarCode}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
          </div>
        </div>

        {/* ================================================================
            TABLET / LAPTOP / DESKTOP LAYOUT (md+): True 4-Sided Compass Table
           ================================================================ */}
        <div className="hidden flex-1 flex-col justify-between gap-2.5 md:flex">
          {/* Top Seat (Across) */}
          <div className="mx-auto w-full max-w-xl">
            <OpponentSeatPanel
              seat={topSeat}
              directionTag="Across · 对家"
              isTurn={state.turnSeat === topSeatIdx}
              isSpectatorInteractive={isSpectator}
              showIndex={showIndex}
              activeRadarCode={activeRadarCode}
              onFocusSeat={() => setFocusedSpectatorSeat(topSeatIdx)}
              onHoverTile={setHoveredTileCode}
              onPinTile={handlePinRadarTile}
            />
          </div>

          {/* 3-Column Classic Compass Table */}
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] items-stretch gap-2.5 lg:gap-3">
            {/* Left Flank: Left Seat + Left Discards */}
            <div className="flex flex-col gap-2">
              <OpponentSeatPanel
                seat={leftSeat}
                directionTag="Left · 上家 (Feeds Chow)"
                isTurn={state.turnSeat === leftSeatIdx}
                isSpectatorInteractive={isSpectator}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                onFocusSeat={() => setFocusedSpectatorSeat(leftSeatIdx)}
                onHoverTile={setHoveredTileCode}
                onPinTile={handlePinRadarTile}
              />
              <div className="flex-1">
                <DiscardPond
                  label={`← ${WIND_BY_ID[leftSeat.seatWind].zh} ${
                    leftSeat.player?.displayName ?? 'Left'
                  }`}
                  subLabel="Discards"
                  discards={leftSeat.discards}
                  seatIndex={leftSeatIdx}
                  lastDiscardSeat={lastDiscardSeat}
                  lastDiscardIndex={lastDiscardIndex}
                  showIndex={showIndex}
                  isTurn={state.turnSeat === leftSeatIdx}
                  activeRadarCode={activeRadarCode}
                  onHoverTile={setHoveredTileCode}
                  onPinTile={handlePinRadarTile}
                />
              </div>
            </div>

            {/* Center Column: Across Discards -> Compass + Spotlight -> Your Discards */}
            <div className="flex flex-col justify-between gap-2">
              <DiscardPond
                label={`↑ ${WIND_BY_ID[topSeat.seatWind].zh} ${
                  topSeat.player?.displayName ?? 'Across'
                }`}
                subLabel="Discards"
                discards={topSeat.discards}
                seatIndex={topSeatIdx}
                lastDiscardSeat={lastDiscardSeat}
                lastDiscardIndex={lastDiscardIndex}
                showIndex={showIndex}
                isTurn={state.turnSeat === topSeatIdx}
                activeRadarCode={activeRadarCode}
                onHoverTile={setHoveredTileCode}
                onPinTile={handlePinRadarTile}
              />

              {/* Center Compass Hub + Latest Discard Spotlight + Radar */}
              <div className="flex flex-col gap-1.5 rounded-2xl border border-emerald-400/30 bg-slate-950/78 px-3.5 py-2.5 shadow-xl backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTileTracker(true)}
                    className="flex items-center gap-2 text-left transition hover:opacity-90"
                    title="Click to open Live Tile Counter"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-lg font-black text-white shadow">
                      {tableWindMeta.zh}
                    </span>
                    <div className="leading-tight">
                      <div className="text-xs font-black">
                        R{state.roundNumber} · {tableWindMeta.label} Wind
                        {state.dealerStreak > 0 && (
                          <span className="ml-1 rounded bg-amber-400/25 px-1 text-[10px] text-amber-200">
                            ×{state.dealerStreak}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-200/85">
                        Wall:{' '}
                        <strong className="text-white">
                          {state.wallRemaining}
                        </strong>{' '}
                        left
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <div className="text-right text-xs font-bold text-slate-200">
                      {state.turnPhase === 'rob_kong_window' ? (
                        <span className="text-amber-300">
                          抢杠 Robbing Kong!
                        </span>
                      ) : state.turnPhase === 'claim_window' ? (
                        <span className="text-amber-300">Claim Window</span>
                      ) : (
                        <span>
                          Turn:{' '}
                          <strong className="text-amber-300">
                            {state.seats[state.turnSeat].player?.displayName ??
                              `Seat ${state.turnSeat + 1}`}
                          </strong>
                        </span>
                      )}
                    </div>

                    {state.timerPaused ? (
                      <span className="rounded-md bg-amber-500/25 px-2 py-0.5 text-[10px] font-black text-amber-200">
                        PAUSED
                      </span>
                    ) : (
                      turnRemainingSec !== null && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-black tabular-nums ${
                            turnRemainingSec <= 5
                              ? 'bg-rose-500/30 text-rose-200'
                              : 'bg-white/10 text-emerald-200'
                          }`}
                        >
                          {turnRemainingSec}s
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Large Latest Discard Spotlight + Matching-Tile Radar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                  {state.lastDiscard ? (
                    <button
                      type="button"
                      onClick={() =>
                        handlePinRadarTile(state.lastDiscard!.tile.code)
                      }
                      onMouseEnter={() =>
                        setHoveredTileCode(state.lastDiscard!.tile.code)
                      }
                      onMouseLeave={() => setHoveredTileCode(null)}
                      className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-left transition hover:bg-amber-500/20"
                      title="Latest discard — click or hover to highlight matching tiles"
                    >
                      <MahjongTile
                        code={state.lastDiscard.tile.code}
                        size="sm"
                        highlighted
                        showIndex={showIndex}
                      />
                      <div className="leading-tight">
                        <div className="text-[9px] font-black uppercase tracking-wider text-amber-300">
                          Latest Discard
                        </div>
                        <div className="text-xs font-extrabold text-white">
                          {formatVirtualTileLabel(state.lastDiscard.tile.code)}{' '}
                          <span className="text-[11px] font-bold text-amber-200/90">
                            ({formatVirtualTileShortIndex(
                              state.lastDiscard.tile.code
                            )}
                            )
                          </span>
                        </div>
                        <div className="max-w-[9rem] truncate text-[10px] font-semibold text-slate-300">
                          by {lastDiscardActorName}
                        </div>
                      </div>
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-200/60">
                      Waiting for first discard...
                    </span>
                  )}

                  {activeRadarStats && (
                    <div className="flex items-center gap-2 rounded-xl border border-sky-400/45 bg-sky-950/75 px-2.5 py-1.5 text-xs">
                      <span className="font-black text-sky-100">
                        {activeRadarStats.zh} ({activeRadarStats.short})
                      </span>
                      <span className="text-[11px] font-bold text-sky-200/85">
                        {activeRadarStats.seen} seen ·{' '}
                        <strong
                          className={
                            activeRadarStats.left === 0
                              ? 'text-slate-400'
                              : activeRadarStats.left === 1
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }
                        >
                          {activeRadarStats.left} left
                        </strong>
                      </span>
                      {pinnedRadarCode && (
                        <button
                          type="button"
                          onClick={() => setPinnedRadarCode(null)}
                          className="rounded bg-white/10 p-0.5 text-slate-200 hover:bg-white/20"
                          aria-label="Clear highlight"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <DiscardPond
                label={`↓ ${WIND_BY_ID[bottomSeat.seatWind].zh} ${
                  isSpectator
                    ? bottomSeat.player?.displayName ?? 'Focus'
                    : 'Your Discards'
                }`}
                discards={bottomSeat.discards}
                seatIndex={bottomSeatIdx}
                lastDiscardSeat={lastDiscardSeat}
                lastDiscardIndex={lastDiscardIndex}
                showIndex={showIndex}
                isTurn={state.turnSeat === bottomSeatIdx}
                activeRadarCode={activeRadarCode}
                onHoverTile={setHoveredTileCode}
                onPinTile={handlePinRadarTile}
              />
            </div>

            {/* Right Flank: Right Seat + Right Discards */}
            <div className="flex flex-col gap-2">
              <OpponentSeatPanel
                seat={rightSeat}
                directionTag="Right · 下家"
                isTurn={state.turnSeat === rightSeatIdx}
                isSpectatorInteractive={isSpectator}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                onFocusSeat={() => setFocusedSpectatorSeat(rightSeatIdx)}
                onHoverTile={setHoveredTileCode}
                onPinTile={handlePinRadarTile}
              />
              <div className="flex-1">
                <DiscardPond
                  label={`→ ${WIND_BY_ID[rightSeat.seatWind].zh} ${
                    rightSeat.player?.displayName ?? 'Right'
                  }`}
                  subLabel="Discards"
                  discards={rightSeat.discards}
                  seatIndex={rightSeatIdx}
                  lastDiscardSeat={lastDiscardSeat}
                  lastDiscardIndex={lastDiscardIndex}
                  showIndex={showIndex}
                  isTurn={state.turnSeat === rightSeatIdx}
                  activeRadarCode={activeRadarCode}
                  onHoverTile={setHoveredTileCode}
                  onPinTile={handlePinRadarTile}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Floating Call Action Bar (with Large Claimed Tile Preview!) */}
        <VirtualActionBar
          config={state.config}
          turnActions={state.myTurnActions}
          claimOptions={state.myClaimOptions}
          submittedClaim={state.mySubmittedClaim}
          isRobKong={state.turnPhase === 'rob_kong_window'}
          claimTile={claimTile}
          claimSourceName={claimSourceName}
          showIndex={showIndex}
          phaseDeadlineAt={state.phaseDeadlineAt}
          timerPaused={state.timerPaused}
          claimTimeLimitSec={state.claimTimeLimitSec}
          onSelfDrawHu={onSelfDrawHu}
          onConcealedKong={onConcealedKong}
          onAddedKong={onAddedKong}
          onClaim={onClaim}
        />

        {/* Bottom Player Dock (Hand, Melds, Flowers, Tenpai & Post-Discard Hints, Controls) */}
        <section
          className={`pb-safe rounded-2xl border p-2.5 shadow-2xl backdrop-blur-md transition sm:p-3 ${
            state.turnSeat === bottomSeatIdx &&
            state.turnPhase === 'awaiting_action'
              ? 'border-amber-400/75 bg-slate-950/85 shadow-[0_0_24px_rgba(251,191,36,0.24)]'
              : 'border-white/15 bg-slate-950/75'
          }`}
        >
          {/* Tenpai / Post-Discard Ready Helper Pill */}
          {activeTenpaiList.length > 0 && (
            <div
              className={`mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1.5 ${
                isPostDiscardPreview
                  ? 'border-amber-400/45 bg-amber-950/55'
                  : 'border-emerald-400/35 bg-emerald-950/70'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider ${
                  isPostDiscardPreview ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                {isPostDiscardPreview
                  ? 'Discard → Ready (听牌) on:'
                  : 'Ready (听牌) — Waiting on:'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeTenpaiList.slice(0, 9).map((w) => {
                  const leftCount = Math.max(
                    0,
                    4 - (seenTileCounts.get(w.code) ?? 0)
                  );
                  return (
                    <span
                      key={w.code}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-1.5 py-0.5"
                      title={`${w.primaryHandName} (${w.maxScore} ${unit}) · ${leftCount} unseen`}
                    >
                      <MahjongTile
                        code={w.code}
                        size="xs"
                        showIndex={showIndex}
                      />
                      <span className="flex flex-col leading-none">
                        <span className="text-[10px] font-black text-amber-300">
                          {w.maxScore} {unit}
                        </span>
                        <span
                          className={`mt-0.5 text-[9px] font-bold ${
                            leftCount === 0
                              ? 'text-slate-400'
                              : leftCount === 1
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {leftCount} left
                        </span>
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom Seat Header + Quick Actions */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-black ${
                  bottomSeat.isDealer
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-emerald-500/25 text-emerald-200'
                }`}
              >
                {WIND_BY_ID[bottomSeat.seatWind].zh}
              </span>
              <span className="text-xs font-black sm:text-sm">
                {bottomSeat.player?.displayName ?? `Seat ${bottomSeatIdx + 1}`}
                {!isSpectator && (
                  <span className="ml-1.5 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-black text-emerald-200">
                    YOU
                  </span>
                )}
              </span>
              <span className="text-xs font-black tabular-nums text-white">
                {bottomSeat.score}
              </span>
              <span
                className={`text-[11px] font-bold tabular-nums ${
                  bottomSeat.netPoints > 0
                    ? 'text-emerald-300'
                    : bottomSeat.netPoints < 0
                    ? 'text-rose-300'
                    : 'text-slate-400'
                }`}
              >
                (
                {bottomSeat.netPoints > 0
                  ? `+${bottomSeat.netPoints}`
                  : bottomSeat.netPoints}
                )
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {!isSpectator && (
                <button
                  type="button"
                  onClick={handleSortClick}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-[11px] font-bold text-slate-200 hover:bg-white/20"
                >
                  <ArrowUpDown className="h-3 w-3" />
                  Sort
                </button>
              )}

              {isMyTurnToDiscard && selectedTileUid !== null && (
                <button
                  type="button"
                  onClick={() => {
                    onDiscard(selectedTileUid);
                    setSelectedTileUid(null);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-400 px-3 text-xs font-black text-slate-950 shadow hover:bg-amber-300"
                >
                  <Send className="h-3 w-3" />
                  Discard
                </button>
              )}
            </div>
          </div>

          {/* Bottom Exposed Melds & Bonus Flowers */}
          {(bottomSeat.melds.length > 0 || bottomSeat.bonuses.length > 0) && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {bottomSeat.melds.map((m, idx) => (
                <div
                  key={idx}
                  className="mj-meld-pop flex items-center gap-0.5 rounded-lg bg-black/35 p-1"
                >
                  {m.tiles.map((t, ti) => {
                    const hidden =
                      m.concealed &&
                      isSpectator &&
                      !state.spectatorOpenHands &&
                      (ti === 0 || ti === 3);
                    return (
                      <MahjongTile
                        key={t.uid}
                        code={t.code}
                        size="sm"
                        faceDown={hidden}
                        showIndex={showIndex}
                        matched={
                          !hidden &&
                          activeRadarCode !== null &&
                          t.code === activeRadarCode
                        }
                        onMouseEnter={
                          hidden
                            ? undefined
                            : () => setHoveredTileCode(t.code)
                        }
                        onMouseLeave={
                          hidden ? undefined : () => setHoveredTileCode(null)
                        }
                        onClick={
                          hidden ? undefined : () => handlePinRadarTile(t.code)
                        }
                      />
                    );
                  })}
                </div>
              ))}
              {bottomSeat.bonuses.length > 0 && (
                <div className="flex items-center gap-0.5 rounded-lg bg-rose-950/50 p-1">
                  {bottomSeat.bonuses.map((b) => (
                    <MahjongTile
                      key={b.uid}
                      code={b.code}
                      size="sm"
                      showIndex={showIndex}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Hand Tiles Rail */}
          <div className="flex flex-wrap items-end justify-center gap-1 pt-2 sm:gap-1.5">
            {displayedBottomHand ? (
              displayedBottomHand.map((tile) => {
                const isFresh =
                  bottomSeat.drawnTileUid !== null &&
                  tile.uid === bottomSeat.drawnTileUid;
                const isSelected = selectedTileUid === tile.uid;
                const isMatched =
                  !isSelected &&
                  activeRadarCode !== null &&
                  tile.code === activeRadarCode;
                return (
                  <MahjongTile
                    key={tile.uid}
                    code={tile.code}
                    size="lg"
                    selected={isSelected}
                    matched={isMatched}
                    freshDraw={isFresh}
                    animateDraw={isFresh}
                    showIndex={showIndex}
                    onClick={() => handleTileTap(tile)}
                    onMouseEnter={() => setHoveredTileCode(tile.code)}
                    onMouseLeave={() => setHoveredTileCode(null)}
                  />
                );
              })
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-1 py-1">
                {Array.from({ length: bottomSeat.handCount }).map((_, idx) => (
                  <MahjongTile key={idx} faceDown size="md" />
                ))}
                <span className="ml-2 text-xs font-semibold text-slate-300">
                  Hidden Hand (Spectator Public Mode)
                </span>
              </div>
            )}
          </div>

          {isMyTurnToDiscard && (
            <p className="mt-1.5 text-center text-[11px] font-semibold text-amber-200/90">
              {selectedTileUid !== null
                ? 'Tap the selected tile again (or press Discard / Enter) to throw it'
                : 'Your turn — tap a tile to inspect & discard'}
            </p>
          )}
        </section>
      </main>

      {/* Docked Desktop/Laptop Side Chat Panel (xl+ wide landscape screens) */}
      {onSendChat && !practiceMode && chatOpen && (
        <aside className="hidden w-80 shrink-0 border-l border-white/10 p-2.5 xl:block xl:w-[340px]">
          <div className="sticky top-14 h-[calc(100dvh-4.5rem)]">
            <VirtualChatPanel
              messages={chatMessages}
              currentUid={currentUid}
              seats={state.seats}
              onSendChat={onSendChat}
              variant="sidebar"
              onClose={() => setChatOpen(false)}
            />
          </div>
        </aside>
      )}
      </div>

      {/* Mobile / Narrow Tablet Slide-Up Chat Drawer */}
      {onSendChat && !practiceMode && chatOpen && (
        <div className="xl:hidden">
          <VirtualChatPanel
            messages={chatMessages}
            currentUid={currentUid}
            seats={state.seats}
            onSendChat={onSendChat}
            variant="drawer"
            onClose={() => setChatOpen(false)}
          />
        </div>
      )}

      {/* Live Tile Counter / Discard Tracker Modal */}
      <VirtualDiscardTrackerModal
        open={showTileTracker}
        seenCounts={seenTileCounts}
        activeCode={activeRadarCode}
        showIndex={showIndex}
        wallRemaining={state.wallRemaining}
        onSelectCode={(code) => setPinnedRadarCode(code)}
        onClose={() => setShowTileTracker(false)}
      />
    </div>
  );
}
