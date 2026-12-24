import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Flag,
  Pause,
  Play,
  Send,
  Smile,
  Sparkles,
  Tag,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  WIND_BY_ID,
  getMahjongVariantShortLabel,
  getScoreUnitLabel,
} from '../../../lib/mahjong';
import {
  computeWaitingTiles,
  sortVirtualTiles,
  type VirtualEmoteEvent,
} from '../../../lib/mahjong/virtual';
import type {
  MahjongSeatIndex,
  MahjongTileCode,
  VirtualClaimType,
  VirtualClientViewState,
  VirtualSeatPublicView,
  VirtualTile,
} from '../../../types';
import { MahjongTile } from './MahjongTile';
import { VirtualActionBar } from './VirtualActionBar';

const QUICK_EMOTES = ['👍', '🔥', '😂', '😱', '👏', '🀄', '🙏', '💀'] as const;

function SeatBadgeCard({
  seat,
  isTurn,
  isSpectatorInteractive,
  showIndex,
  compact = false,
  onFocusSeat,
}: {
  seat: VirtualSeatPublicView;
  isTurn: boolean;
  isSpectatorInteractive: boolean;
  showIndex: boolean;
  compact?: boolean;
  onFocusSeat?: () => void;
}) {
  const wind = WIND_BY_ID[seat.seatWind];
  const player = seat.player;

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
      className={`rounded-xl border px-2.5 py-1.5 text-white transition ${
        isTurn
          ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_16px_rgba(251,191,36,0.3)]'
          : 'border-white/15 bg-slate-950/65'
      } ${isSpectatorInteractive ? 'cursor-pointer hover:border-emerald-400/60' : ''}`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
              seat.isDealer
                ? 'bg-amber-400 text-slate-950'
                : 'bg-emerald-500/25 text-emerald-200'
            }`}
          >
            {wind.zh}
          </span>
          <span className="truncate text-xs font-extrabold">
            {player?.displayName ?? `Seat ${seat.seatIndex + 1}`}
          </span>
          {seat.isDealer && (
            <Crown className="h-3 w-3 shrink-0 text-amber-400" />
          )}
          {player && !player.connected && (
            <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">
              Offline
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-baseline gap-1">
          <span className="text-xs font-black tabular-nums">{seat.score}</span>
          <span
            className={`text-[10px] font-bold tabular-nums ${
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

      {/* Melds & Flowers Row */}
      {(seat.melds.length > 0 || seat.bonuses.length > 0) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {seat.melds.map((m, idx) => (
            <div
              key={idx}
              className="flex items-center gap-0.5 rounded bg-black/30 p-0.5"
            >
              {m.tiles.map((t, ti) => (
                <MahjongTile
                  key={t.uid}
                  code={t.code}
                  size="xs"
                  faceDown={m.concealed && (ti === 0 || ti === 3)}
                  showIndex={showIndex}
                />
              ))}
            </div>
          ))}
          {seat.bonuses.length > 0 && (
            <div className="flex items-center gap-0.5 rounded bg-rose-950/40 p-0.5">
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

      {/* Opponent Concealed Hand (either face-up for Open-Hands Spectators or compact backs) */}
      {!compact && (
        <div className="mt-1.5 flex flex-wrap items-center gap-0.5">
          {seat.hand ? (
            seat.hand.map((t) => (
              <MahjongTile
                key={t.uid}
                code={t.code}
                size="xs"
                showIndex={showIndex}
              />
            ))
          ) : (
            <div className="flex items-center gap-0.5">
              {Array.from({ length: Math.min(seat.handCount, 14) }).map(
                (_, idx) => (
                  <div
                    key={idx}
                    className="h-4 w-2.5 rounded-[2px] border border-emerald-900 bg-emerald-600/90"
                  />
                )
              )}
              <span className="ml-1 text-[10px] font-bold text-emerald-200/70">
                {seat.handCount}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiscardGrid({
  label,
  discards,
  seatIndex,
  lastDiscardSeat,
  lastDiscardIndex,
  showIndex,
  isTurn,
}: {
  label: string;
  discards: VirtualTile[];
  seatIndex: MahjongSeatIndex;
  lastDiscardSeat: MahjongSeatIndex | null;
  lastDiscardIndex: number | null;
  showIndex: boolean;
  isTurn: boolean;
}) {
  return (
    <div
      className={`flex min-h-[78px] flex-col rounded-xl border p-1.5 transition sm:min-h-[96px] sm:p-2 ${
        isTurn
          ? 'border-amber-400/50 bg-emerald-950/55'
          : 'border-white/10 bg-emerald-950/35'
      }`}
    >
      <div className="mb-1 flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-emerald-200/70">
        <span className="truncate">{label}</span>
        <span>{discards.length}</span>
      </div>
      <div className="flex flex-wrap gap-0.5 sm:gap-1">
        {discards.map((t, idx) => (
          <MahjongTile
            key={t.uid}
            code={t.code}
            size="xs"
            showIndex={showIndex}
            highlighted={
              lastDiscardSeat === seatIndex && lastDiscardIndex === idx
            }
          />
        ))}
      </div>
    </div>
  );
}

export function VirtualTableBoard({
  state,
  currentUid,
  muted,
  recentEmotes,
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
}: {
  state: VirtualClientViewState;
  currentUid: string;
  muted: boolean;
  recentEmotes: VirtualEmoteEvent[];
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
}) {
  const [focusedSpectatorSeat, setFocusedSpectatorSeat] =
    useState<MahjongSeatIndex>(0);
  const [selectedTileUid, setSelectedTileUid] = useState<number | null>(null);
  const [showIndex, setShowIndex] = useState(false);
  const [autoSort, setAutoSort] = useState(true);
  const [customOrderUids, setCustomOrderUids] = useState<number[]>([]);
  const [showEmotePicker, setShowEmotePicker] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isHost = currentUid === state.hostId;
  const isSpectator = state.viewerRole === 'spectator';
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

  const turnRemainingSec =
    state.phaseDeadlineAt && !state.timerPaused
      ? Math.max(0, Math.ceil((state.phaseDeadlineAt - nowMs) / 1000))
      : null;

  // Compute displayed bottom hand (separating newly drawn tile on the right!)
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

  // Compute Tenpai / Waiting tiles when bottom player has 13 - 3*melds tiles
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

  function handleTileTap(tile: VirtualTile) {
    if (!isMyTurnToDiscard) return;
    if (selectedTileUid === tile.uid) {
      onDiscard(tile.uid);
      setSelectedTileUid(null);
    } else {
      setSelectedTileUid(tile.uid);
    }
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

  const showInstantToast =
    state.lastInstantNotice &&
    nowMs - state.lastInstantNotice.createdAt < 4500;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)] text-white">
      {/* Top HUD Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/60 px-2.5 py-2 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave table"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onCopyCode}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[11px] font-black tracking-wider text-amber-200 hover:bg-amber-500/25"
            title="Copy room code"
          >
            <span>{state.roomCode}</span>
            <Copy className="h-3 w-3" />
          </button>

          <span className="hidden rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-emerald-200 sm:inline-flex">
            {getMahjongVariantShortLabel(state.config.variant)} ·{' '}
            {state.config.minScore === 0
              ? 'Chicken'
              : `Min ${state.config.minScore} ${unit}`}{' '}
            ·{' '}
            {state.config.maxCap > 0 ? `Cap ${state.config.maxCap}` : 'No Cap'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Spectator indicator / Host open-hands toggle */}
          {isHost ? (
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
          )}

          <button
            type="button"
            onClick={() => setShowIndex((p) => !p)}
            title="Toggle English tile indices (1W, 5D, E)"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              showIndex
                ? 'border-emerald-400/50 bg-emerald-500/25 text-emerald-200'
                : 'border-white/15 bg-white/10 text-slate-300 hover:bg-white/20'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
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
              <div className="absolute right-0 top-10 z-30 flex gap-1 rounded-2xl border border-white/20 bg-slate-950/95 p-1.5 shadow-2xl">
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
                title={state.timerPaused ? 'Resume timer' : 'Pause timer'}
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
                title="End Session & Save to Leaderboard"
                className="flex h-8 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 text-[11px] font-extrabold text-rose-200 hover:bg-rose-500/30"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">End</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Felt Table Area */}
      <main className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-2 px-2 py-2 sm:gap-3 sm:px-4 sm:py-3">
        {/* Floating Instant Bonus Payout & Emote Toasts */}
        <div className="pointer-events-none fixed left-1/2 top-14 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {showInstantToast && state.lastInstantNotice && (
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/90 px-4 py-1.5 text-xs font-black text-amber-200 shadow-2xl backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>
                {state.lastInstantNotice.receiverName} ·{' '}
                {state.lastInstantNotice.label} (+
                {state.lastInstantNotice.deltas[state.lastInstantNotice.receiverSeat]}
                )
              </span>
            </div>
          )}
          {recentEmotes.map((em) => (
            <div
              key={`${em.uid}-${em.sentAt}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/85 px-3 py-1 text-xs font-bold text-white shadow-lg"
            >
              <span className="text-base">{em.emoji}</span>
              <span className="max-w-[8rem] truncate">{em.displayName}</span>
            </div>
          ))}
        </div>

        {/* Opponent Row (Across + Left/Right compact on mobile, classic surround on desktop) */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <SeatBadgeCard
            seat={leftSeat}
            isTurn={state.turnSeat === leftSeatIdx}
            isSpectatorInteractive={isSpectator}
            showIndex={showIndex}
            onFocusSeat={() => setFocusedSpectatorSeat(leftSeatIdx)}
          />
          <SeatBadgeCard
            seat={topSeat}
            isTurn={state.turnSeat === topSeatIdx}
            isSpectatorInteractive={isSpectator}
            showIndex={showIndex}
            onFocusSeat={() => setFocusedSpectatorSeat(topSeatIdx)}
          />
          <SeatBadgeCard
            seat={rightSeat}
            isTurn={state.turnSeat === rightSeatIdx}
            isSpectatorInteractive={isSpectator}
            showIndex={showIndex}
            onFocusSeat={() => setFocusedSpectatorSeat(rightSeatIdx)}
          />
        </div>

        {/* Center Compass + 4-Quadrant Discard Table */}
        <section className="flex flex-col gap-2">
          {/* Center Table Info Strip */}
          <div className="mx-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-emerald-400/25 bg-slate-950/75 px-3.5 py-2 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-base font-black text-white shadow">
                {tableWindMeta.zh}
              </span>
              <div className="leading-tight">
                <div className="text-xs font-black">
                  R{state.roundNumber} · {tableWindMeta.label}
                  {state.dealerStreak > 0 && (
                    <span className="ml-1 rounded bg-amber-400/25 px-1 text-[10px] text-amber-200">
                      ×{state.dealerStreak}
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-semibold text-emerald-200/80">
                  Wall: <strong className="text-white">{state.wallRemaining}</strong> left
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-white/15" />

            <div className="text-xs font-bold text-slate-200">
              {state.turnPhase === 'rob_kong_window' ? (
                <span className="text-amber-300">抢杠 Robbing Kong Window!</span>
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

          {/* 4-Quadrant Discards */}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
            <DiscardGrid
              label={`${WIND_BY_ID[leftSeat.seatWind].zh} ${leftSeat.player?.displayName ?? 'Left'}`}
              discards={leftSeat.discards}
              seatIndex={leftSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === leftSeatIdx}
            />
            <DiscardGrid
              label={`${WIND_BY_ID[topSeat.seatWind].zh} ${topSeat.player?.displayName ?? 'Across'}`}
              discards={topSeat.discards}
              seatIndex={topSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === topSeatIdx}
            />
            <DiscardGrid
              label={`${WIND_BY_ID[bottomSeat.seatWind].zh} ${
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
            />
            <DiscardGrid
              label={`${WIND_BY_ID[rightSeat.seatWind].zh} ${rightSeat.player?.displayName ?? 'Right'}`}
              discards={rightSeat.discards}
              seatIndex={rightSeatIdx}
              lastDiscardSeat={lastDiscardSeat}
              lastDiscardIndex={lastDiscardIndex}
              showIndex={showIndex}
              isTurn={state.turnSeat === rightSeatIdx}
            />
          </div>
        </section>

        {/* Floating Call Action Bar */}
        <VirtualActionBar
          config={state.config}
          turnActions={state.myTurnActions}
          claimOptions={state.myClaimOptions}
          submittedClaim={state.mySubmittedClaim}
          isRobKong={state.turnPhase === 'rob_kong_window'}
          phaseDeadlineAt={state.phaseDeadlineAt}
          timerPaused={state.timerPaused}
          claimTimeLimitSec={state.claimTimeLimitSec}
          onSelfDrawHu={onSelfDrawHu}
          onConcealedKong={onConcealedKong}
          onAddedKong={onAddedKong}
          onClaim={onClaim}
        />

        {/* Bottom Player Dock (Hand, Melds, Flowers, Tenpai Hints, Controls) */}
        <section
          className={`rounded-2xl border p-2.5 shadow-2xl backdrop-blur-md transition sm:p-3.5 ${
            state.turnSeat === bottomSeatIdx && state.turnPhase === 'awaiting_action'
              ? 'border-amber-400/70 bg-slate-950/80 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
              : 'border-white/15 bg-slate-950/70'
          }`}
        >
          {/* Tenpai / Waiting Tiles Helper Pill */}
          {waitingTiles.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-950/70 px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3 w-3" />
                Ready (听牌) — Waiting on:
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {waitingTiles.slice(0, 9).map((w) => (
                  <span
                    key={w.code}
                    className="inline-flex items-center gap-0.5 rounded-md bg-white/10 px-1 py-0.5"
                    title={`${w.primaryHandName} (${w.maxScore} ${unit})`}
                  >
                    <MahjongTile code={w.code} size="xs" showIndex={showIndex} />
                    <span className="text-[10px] font-black text-amber-300">
                      {w.maxScore}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Seat Header + Melds + Flowers + Quick Actions */}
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
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              {bottomSeat.melds.map((m, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-0.5 rounded-lg bg-black/35 p-1"
                >
                  {m.tiles.map((t, ti) => (
                    <MahjongTile
                      key={t.uid}
                      code={t.code}
                      size="sm"
                      faceDown={
                        m.concealed &&
                        isSpectator &&
                        !state.spectatorOpenHands &&
                        (ti === 0 || ti === 3)
                      }
                      showIndex={showIndex}
                    />
                  ))}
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
                return (
                  <MahjongTile
                    key={tile.uid}
                    code={tile.code}
                    size="lg"
                    selected={selectedTileUid === tile.uid}
                    freshDraw={isFresh}
                    showIndex={showIndex}
                    onClick={
                      isMyTurnToDiscard ? () => handleTileTap(tile) : undefined
                    }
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
            <p className="mt-2 text-center text-[11px] font-semibold text-amber-200/90">
              {selectedTileUid !== null
                ? 'Tap the selected tile again (or press Discard) to throw it'
                : 'Your turn — tap a tile to select and discard'}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
