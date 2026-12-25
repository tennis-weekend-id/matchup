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
  BONUS_TILE_META,
  computeWaitingTiles,
  formatVirtualTileLabel,
  formatVirtualTileShortIndex,
  getBonusTileTooltip,
  hasBotSeats,
  isBonusTileCode,
  isSeatMatchedBonusTile,
  isStandardTileCode,
  sortVirtualTiles,
  type VirtualChatMessage,
  type VirtualEmoteEvent,
} from '../../../lib/mahjong/virtual';
import type {
  MahjongSeatIndex,
  MahjongTileCode,
  MahjongVariant,
  VirtualClaimType,
  VirtualClientViewState,
  VirtualDiscardPoolEntry,
  VirtualMeld,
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

interface TileInspection {
  code: VirtualTileCode;
  sourceLabel?: string | null;
}

interface TileBreakdown {
  discarded: number;
  melded: number;
  inHand: number;
  seenTotal: number;
  leftUnknown: number;
}

function getMeldBadge(meld: VirtualMeld): { zh: string; label: string } {
  if (meld.kind === 'chow') return { zh: '吃', label: 'Chow' };
  if (meld.kind === 'pong') return { zh: '碰', label: 'Pong' };
  if (meld.concealed) return { zh: '暗杠', label: 'Concealed Kong' };
  return { zh: '杠', label: 'Kong' };
}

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

function SeatMeldTray({
  seat,
  variant,
  unit,
  tileSize,
  showIndex,
  activeRadarCode,
  hideConcealedOuter,
  onInspectTile,
  onPinTile,
}: {
  seat: VirtualSeatPublicView;
  variant: MahjongVariant;
  unit: string;
  tileSize: 'xs' | 'sm';
  showIndex: boolean;
  activeRadarCode: VirtualTileCode | null;
  hideConcealedOuter: boolean;
  onInspectTile: (info: TileInspection | null) => void;
  onPinTile: (info: TileInspection) => void;
}) {
  if (seat.melds.length === 0 && seat.bonuses.length === 0) {
    return null;
  }

  const seatName = seat.player?.displayName ?? `Seat ${seat.seatIndex + 1}`;
  const windZh = WIND_BY_ID[seat.seatWind].zh;
  const matchedBonusCount = seat.bonuses.reduce(
    (count, b) =>
      count + (isSeatMatchedBonusTile(b.code, seat.seatWind, variant) ? 1 : 0),
    0
  );

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {seat.melds.map((meld, mIdx) => {
        const badge = getMeldBadge(meld);
        return (
          <div
            key={mIdx}
            className="mj-meld-pop flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/40 p-1"
            title={`${seatName} (${windZh}) · ${badge.label}`}
          >
            <span className="mr-0.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[8px] font-black leading-none text-emerald-200">
              {badge.zh}
            </span>
            {meld.tiles.map((t, ti) => {
              const faceDown =
                meld.concealed &&
                hideConcealedOuter &&
                (ti === 0 || ti === 3);
              const info: TileInspection = {
                code: t.code,
                sourceLabel: `${seatName} (${windZh}) · ${badge.label}`,
              };
              return (
                <MahjongTile
                  key={t.uid}
                  code={t.code}
                  size={tileSize}
                  faceDown={faceDown}
                  showIndex={showIndex}
                  matched={
                    !faceDown &&
                    activeRadarCode !== null &&
                    t.code === activeRadarCode
                  }
                  title={
                    faceDown
                      ? 'Concealed Kong'
                      : `${formatVirtualTileLabel(t.code)} (${formatVirtualTileShortIndex(
                          t.code
                        )}) — ${info.sourceLabel}`
                  }
                  onMouseEnter={
                    faceDown ? undefined : () => onInspectTile(info)
                  }
                  onMouseLeave={
                    faceDown ? undefined : () => onInspectTile(null)
                  }
                  onClick={faceDown ? undefined : () => onPinTile(info)}
                />
              );
            })}
          </div>
        );
      })}

      {seat.bonuses.length > 0 && (
        <div
          className={`flex items-center gap-0.5 rounded-lg border p-1 ${
            matchedBonusCount > 0
              ? 'border-amber-400/45 bg-amber-950/35'
              : 'border-rose-400/25 bg-rose-950/45'
          }`}
          title={`${seatName} (${windZh}) · Bonus Flowers/Seasons${
            matchedBonusCount > 0
              ? ` (+${matchedBonusCount} ${unit} matched)`
              : ''
          }`}
        >
          <span
            className={`mr-0.5 text-[9px] font-black leading-none ${
              matchedBonusCount > 0 ? 'text-amber-200' : 'text-rose-200'
            }`}
          >
            花
          </span>
          {matchedBonusCount > 0 && (
            <span className="mr-0.5 rounded bg-amber-400/25 px-1 py-0.5 text-[8px] font-black leading-none text-amber-200">
              +{matchedBonusCount}
            </span>
          )}
          {seat.bonuses.map((b) => {
            const isSeatMatch = isSeatMatchedBonusTile(
              b.code,
              seat.seatWind,
              variant
            );
            const isOffSeat = variant !== 'mcr' && !isSeatMatch;
            return (
              <MahjongTile
                key={b.uid}
                code={b.code}
                size={tileSize}
                seatMatched={isSeatMatch}
                dimmed={isOffSeat}
                showIndex={showIndex}
                title={getBonusTileTooltip(b.code, seat.seatWind, variant, unit)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function OpponentSeatPanel({
  seat,
  variant,
  unit,
  directionTag,
  isTurn,
  isSpectatorInteractive,
  showIndex,
  activeRadarCode,
  layout = 'side',
  onFocusSeat,
  onInspectTile,
  onPinTile,
}: {
  seat: VirtualSeatPublicView;
  variant: MahjongVariant;
  unit: string;
  directionTag: string;
  isTurn: boolean;
  isSpectatorInteractive: boolean;
  showIndex: boolean;
  activeRadarCode: VirtualTileCode | null;
  layout?: 'top' | 'side' | 'mobile';
  onFocusSeat?: () => void;
  onInspectTile: (info: TileInspection | null) => void;
  onPinTile: (info: TileInspection) => void;
}) {
  const wind = WIND_BY_ID[seat.seatWind];
  const player = seat.player;
  const isBot = Boolean(player?.isBot);
  const hasExposed = seat.melds.length > 0 || seat.bonuses.length > 0;
  const isMobile = layout === 'mobile';
  const tileSize = isMobile ? 'xs' : 'sm';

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
      className={`flex flex-col rounded-xl border text-white transition ${
        isMobile ? 'px-2 py-1.5' : 'px-3 py-2'
      } ${
        layout === 'side' ? 'h-full justify-between' : ''
      } ${
        isTurn
          ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_18px_rgba(251,191,36,0.3)]'
          : 'border-white/15 bg-slate-950/65'
      } ${
        isSpectatorInteractive ? 'cursor-pointer hover:border-emerald-400/60' : ''
      }`}
    >
      {/* Header Row: Wind + Name + Score */}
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
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1">
              <span className="truncate text-xs font-extrabold">
                {player?.displayName ?? `Seat ${seat.seatIndex + 1}`}
              </span>
              {seat.isDealer && (
                <Crown className="h-3 w-3 shrink-0 text-amber-400" />
              )}
              {isBot && <Bot className="h-3 w-3 shrink-0 text-sky-300" />}
              {player && !player.connected && !isBot && (
                <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">
                  Off
                </span>
              )}
            </div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-200/70">
              {directionTag} · {seat.handCount} in hand
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end leading-tight">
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

      {/* Always-Visible Exposed Melds (Chow / Pong / Kong) & Flowers */}
      {hasExposed ? (
        <div className="mt-2 border-t border-white/10 pt-1.5">
          <SeatMeldTray
            seat={seat}
            variant={variant}
            unit={unit}
            tileSize={tileSize}
            showIndex={showIndex}
            activeRadarCode={activeRadarCode}
            hideConcealedOuter={!seat.hand}
            onInspectTile={onInspectTile}
            onPinTile={onPinTile}
          />
        </div>
      ) : (
        layout === 'side' && (
          <div className="my-2 flex flex-1 items-center justify-center rounded-lg border border-dashed border-white/10 bg-black/15 px-2 py-3 text-center text-[10px] font-semibold text-emerald-200/45">
            No exposed Chow / Pong / Kong
          </div>
        )
      )}

      {/* Open Hand (Spectator Open Hands / Practice Peek) or Compact Tile Backs */}
      {seat.hand ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-0.5 border-t border-white/10 pt-1.5">
          {sortVirtualTiles(seat.hand).map((t) => {
            const info: TileInspection = {
              code: t.code,
              sourceLabel: `${
                player?.displayName ?? `Seat ${seat.seatIndex + 1}`
              } (Hand)`,
            };
            return (
              <MahjongTile
                key={t.uid}
                code={t.code}
                size="xs"
                showIndex={showIndex}
                matched={activeRadarCode !== null && t.code === activeRadarCode}
                onMouseEnter={() => onInspectTile(info)}
                onMouseLeave={() => onInspectTile(null)}
                onClick={() => onPinTile(info)}
              />
            );
          })}
        </div>
      ) : (
        !isMobile && (
          <div className="mt-1.5 flex items-center gap-0.5 pt-1">
            {Array.from({ length: Math.min(seat.handCount, 14) }).map(
              (_, idx) => (
                <div
                  key={idx}
                  className="h-3.5 w-2 rounded-[2px] border border-emerald-950 bg-gradient-to-b from-emerald-500 to-emerald-700 shadow-2xs"
                />
              )
            )}
          </div>
        )
      )}
    </div>
  );
}

function CentralDiscardPond({
  state,
  entries,
  turnRemainingSec,
  showIndex,
  activeRadarCode,
  activeInspection,
  activeBreakdown,
  isPinned,
  onOpenTileTracker,
  onInspectTile,
  onPinTile,
  onClearPin,
}: {
  state: VirtualClientViewState;
  entries: readonly VirtualDiscardPoolEntry[];
  turnRemainingSec: number | null;
  showIndex: boolean;
  activeRadarCode: VirtualTileCode | null;
  activeInspection: TileInspection | null;
  activeBreakdown: TileBreakdown | null;
  isPinned: boolean;
  onOpenTileTracker: () => void;
  onInspectTile: (info: TileInspection | null) => void;
  onPinTile: (info: TileInspection) => void;
  onClearPin: () => void;
}) {
  const pondScrollRef = useRef<HTMLDivElement | null>(null);
  const tableWindMeta = WIND_BY_ID[state.tableWind];
  const lastDiscard = state.lastDiscard;
  const lastDiscardSeatView =
    lastDiscard !== null ? state.seats[lastDiscard.seat] : null;
  const lastDiscardActorName =
    lastDiscardSeatView?.player?.displayName ??
    (lastDiscard !== null ? `Seat ${lastDiscard.seat + 1}` : null);
  const lastDiscardWindZh = lastDiscardSeatView
    ? WIND_BY_ID[lastDiscardSeatView.seatWind].zh
    : null;

  // Auto-scroll mobile pond to the newest discard whenever a tile is thrown
  useEffect(() => {
    const el = pondScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [entries.length]);

  const latestSpotlightInfo: TileInspection | null =
    lastDiscard && lastDiscardActorName
      ? {
          code: lastDiscard.tile.code,
          sourceLabel: `Last discard by ${lastDiscardActorName} (${lastDiscardWindZh})`,
        }
      : null;

  return (
    <section className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-emerald-300/25 bg-emerald-950/60 shadow-[inset_0_2px_24px_rgba(0,0,0,0.42)] backdrop-blur-xs">
      {/* Top Bar: Compass + Wall + Turn + Latest Discard Spotlight */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/75 px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenTileTracker}
            className="flex items-center gap-2 text-left transition hover:opacity-90"
            title="Open Full 34-Tile Counter"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-base font-black text-white shadow sm:h-9 sm:w-9 sm:text-lg">
              {tableWindMeta.zh}
            </span>
            <div className="leading-tight">
              <div className="text-[11px] font-black sm:text-xs">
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
                  <span className="text-amber-300">抢杠 Rob Kong!</span>
                ) : state.turnPhase === 'claim_window' ? (
                  <span className="text-amber-300">Claim Window</span>
                ) : (
                  <span className="text-amber-200">
                    Turn:{' '}
                    <strong>
                      {state.seats[state.turnSeat].player?.displayName ??
                        `Seat ${state.turnSeat + 1}`}
                    </strong>
                  </span>
                )}
                {turnRemainingSec !== null && !state.timerPaused && (
                  <span
                    className={`ml-1 rounded px-1 py-0.5 text-[10px] font-black tabular-nums ${
                      turnRemainingSec <= 5
                        ? 'bg-rose-500/30 text-rose-200'
                        : 'bg-white/10 text-emerald-200'
                    }`}
                  >
                    {turnRemainingSec}s
                  </span>
                )}
              </div>
            </div>
          </button>
        </div>

        {/* Latest Discard Spotlight (Who threw what!) */}
        {lastDiscard && latestSpotlightInfo ? (
          <button
            type="button"
            onClick={() => onPinTile(latestSpotlightInfo)}
            onMouseEnter={() => onInspectTile(latestSpotlightInfo)}
            onMouseLeave={() => onInspectTile(null)}
            className="flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/12 px-2.5 py-1 text-left transition hover:bg-amber-500/20"
            title="Latest discard — hover or tap to track copies"
          >
            <MahjongTile
              code={lastDiscard.tile.code}
              size="sm"
              highlighted
              showIndex={showIndex}
            />
            <div className="leading-tight">
              <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-amber-300">
                <span>Last Discard</span>
                {lastDiscardWindZh && (
                  <span className="rounded bg-amber-400/25 px-1 text-amber-100">
                    {lastDiscardWindZh}
                  </span>
                )}
              </div>
              <div className="text-xs font-extrabold text-white">
                {formatVirtualTileLabel(lastDiscard.tile.code)}{' '}
                <span className="text-[10px] font-bold text-amber-200/90">
                  ({formatVirtualTileShortIndex(lastDiscard.tile.code)})
                </span>
              </div>
              <div className="max-w-[8.5rem] truncate text-[10px] font-semibold text-slate-200">
                by {lastDiscardActorName}
              </div>
            </div>
          </button>
        ) : (
          <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-emerald-200/60">
            Waiting for first discard...
          </span>
        )}
      </div>

      {/* Unified Central Felt Discard Pool */}
      <div className="flex flex-1 flex-col px-2.5 py-2 sm:px-3 sm:py-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-emerald-200/75">
          <span>Center Discard Pond</span>
          <span className="tabular-nums text-emerald-300/80">
            {entries.length} tile{entries.length === 1 ? '' : 's'} discarded
          </span>
        </div>

        <div
          ref={pondScrollRef}
          className="max-h-[210px] min-h-[96px] flex-1 overflow-y-auto pt-1.5 md:max-h-none md:min-h-[150px] md:overflow-visible"
        >
          {entries.length === 0 ? (
            <div className="flex h-full min-h-[88px] items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/15 text-xs font-semibold text-emerald-200/45">
              Discarded tiles from all 4 players appear here
            </div>
          ) : (
            <div className="flex flex-wrap content-start gap-1 sm:gap-1.5">
              {entries.map((entry) => {
                const isLatest =
                  lastDiscard !== null &&
                  entry.tile.uid === lastDiscard.tile.uid;
                const seatView = state.seats[entry.seat];
                const throwerName =
                  seatView?.player?.displayName ?? `Seat ${entry.seat + 1}`;
                const throwerWindZh = seatView
                  ? WIND_BY_ID[seatView.seatWind].zh
                  : '';
                const info: TileInspection = {
                  code: entry.tile.code,
                  sourceLabel: `Discarded by ${throwerName} (${throwerWindZh})`,
                };
                const isMatched =
                  activeRadarCode !== null &&
                  entry.tile.code === activeRadarCode;

                return (
                  <MahjongTile
                    key={entry.tile.uid}
                    code={entry.tile.code}
                    size="discard"
                    showIndex={showIndex}
                    isLatestDiscard={isLatest}
                    matched={isMatched}
                    cornerTag={isLatest ? throwerWindZh : null}
                    title={`${formatVirtualTileLabel(
                      entry.tile.code
                    )} (${formatVirtualTileShortIndex(
                      entry.tile.code
                    )}) — ${info.sourceLabel}`}
                    onMouseEnter={() => onInspectTile(info)}
                    onMouseLeave={() => onInspectTile(null)}
                    onClick={() => onPinTile(info)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Fixed Bottom Strategy Tile Tracker Bar (zero layout jump) */}
      <div className="min-h-[42px] border-t border-white/10 bg-slate-950/78 px-3 py-1.5">
        {activeInspection && activeBreakdown ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-black text-sky-200">
                <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[11px] text-sky-100">
                  {formatVirtualTileLabel(activeInspection.code)}{' '}
                  {formatVirtualTileShortIndex(activeInspection.code)}
                </span>
              </span>

              {activeInspection.sourceLabel && (
                <span className="max-w-[12rem] truncate text-[11px] font-semibold text-slate-300">
                  {activeInspection.sourceLabel}
                </span>
              )}

              <div className="flex flex-wrap items-center gap-1 text-[10px] font-extrabold sm:text-[11px]">
                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-slate-200">
                  {activeBreakdown.discarded} discarded
                </span>
                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                  {activeBreakdown.melded} melded
                </span>
                {activeBreakdown.inHand > 0 && (
                  <span className="rounded-md bg-indigo-500/25 px-1.5 py-0.5 text-indigo-200">
                    {activeBreakdown.inHand} in hand
                  </span>
                )}
                <span
                  className={`rounded-md px-1.5 py-0.5 font-black ${
                    activeBreakdown.leftUnknown === 0
                      ? 'bg-slate-700/80 text-slate-300'
                      : activeBreakdown.leftUnknown === 1
                      ? 'bg-rose-500/25 text-rose-200'
                      : activeBreakdown.leftUnknown === 2
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-emerald-500/25 text-emerald-200'
                  }`}
                >
                  {activeBreakdown.leftUnknown} left (wall / others)
                </span>
              </div>
            </div>

            {isPinned && (
              <button
                type="button"
                onClick={onClearPin}
                aria-label="Clear tracked tile"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex min-h-[26px] items-center justify-between gap-2 text-[11px] font-medium text-emerald-200/65">
            <span>
              Hover or tap any discard or exposed Chow / Pong / Kong to see how
              many copies remain.
            </span>
            <button
              type="button"
              onClick={onOpenTileTracker}
              className="shrink-0 rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200 hover:bg-white/15"
            >
              All 34 Tiles
            </button>
          </div>
        )}
      </div>
    </section>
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
  const [hoveredInspection, setHoveredInspection] =
    useState<TileInspection | null>(null);
  const [pinnedInspection, setPinnedInspection] =
    useState<TileInspection | null>(null);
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

  // Dramatic callout stamps on Pong / Chow / Kong / Hu / Flower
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

  // Unread chat messages + brief preview pill when chat is collapsed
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

  // Keyboard shortcuts on desktop: Enter confirms selected discard, Escape clears overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTileUid(null);
        setPinnedInspection(null);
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

  // Unified chronological central discard pool (with safe fallback for older snapshots)
  const centralDiscards = useMemo<VirtualDiscardPoolEntry[]>(() => {
    const totalSeatDiscards = state.seats.reduce(
      (sum, s) => sum + s.discards.length,
      0
    );
    if (state.discardPool && (state.discardPool.length > 0 || totalSeatDiscards === 0)) {
      return state.discardPool;
    }
    const merged: VirtualDiscardPoolEntry[] = [];
    const maxLen = Math.max(...state.seats.map((s) => s.discards.length), 0);
    let seq = 1;
    for (let i = 0; i < maxLen; i++) {
      for (let seatOffset = 0; seatOffset < 4; seatOffset++) {
        const seatIdx = ((state.dealerSeat + seatOffset) %
          4) as MahjongSeatIndex;
        const t = state.seats[seatIdx].discards[i];
        if (t) {
          merged.push({ tile: t, seat: seatIdx, seq: seq++ });
        }
      }
    }
    if (state.lastDiscard) {
      const idx = merged.findIndex(
        (e) => e.tile.uid === state.lastDiscard!.tile.uid
      );
      if (idx !== -1 && idx !== merged.length - 1) {
        const [latest] = merged.splice(idx, 1);
        merged.push(latest);
      }
    }
    return merged;
  }, [state.discardPool, state.seats, state.dealerSeat, state.lastDiscard]);

  // Displayed bottom hand (separating newly drawn tile on the right)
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

  // Honest visible tile breakdown (discarded vs exposed melds vs your own hand)
  const tileBreakdowns = useMemo(() => {
    const discardedMap = new Map<VirtualTileCode, number>();
    const meldedMap = new Map<VirtualTileCode, number>();
    const inHandMap = new Map<VirtualTileCode, number>();
    const seenTotalMap = new Map<VirtualTileCode, number>();

    const bump = (map: Map<VirtualTileCode, number>, code: VirtualTileCode) => {
      map.set(code, (map.get(code) ?? 0) + 1);
      seenTotalMap.set(code, (seenTotalMap.get(code) ?? 0) + 1);
    };

    for (const entry of centralDiscards) {
      bump(discardedMap, entry.tile.code);
    }
    for (const s of state.seats) {
      for (const m of s.melds) {
        // Never leak opponent concealed kong identities unless hands are revealed
        if (m.concealed && !s.hand) continue;
        for (const t of m.tiles) bump(meldedMap, t.code);
      }
    }
    if (bottomSeat.hand) {
      for (const t of bottomSeat.hand) bump(inHandMap, t.code);
    }

    return {
      seenTotalMap,
      getBreakdown(code: VirtualTileCode): TileBreakdown | null {
        if (!isStandardTileCode(code)) return null;
        const discarded = discardedMap.get(code) ?? 0;
        const melded = meldedMap.get(code) ?? 0;
        const inHand = inHandMap.get(code) ?? 0;
        const seenTotal = discarded + melded + inHand;
        return {
          discarded,
          melded,
          inHand,
          seenTotal,
          leftUnknown: Math.max(0, 4 - seenTotal),
        };
      },
    };
  }, [centralDiscards, state.seats, bottomSeat.hand]);

  const selectedHandTile = useMemo(() => {
    if (selectedTileUid === null || !bottomSeat.hand) return null;
    return bottomSeat.hand.find((t) => t.uid === selectedTileUid) ?? null;
  }, [selectedTileUid, bottomSeat.hand]);

  const activeInspection: TileInspection | null =
    hoveredInspection ??
    (selectedHandTile
      ? { code: selectedHandTile.code, sourceLabel: 'Selected in your hand' }
      : null) ??
    pinnedInspection;

  const activeRadarCode: VirtualTileCode | null = activeInspection?.code ?? null;
  const activeBreakdown = activeRadarCode
    ? tileBreakdowns.getBreakdown(activeRadarCode)
    : null;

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

  // Post-Discard Tenpai Preview when selecting a tile on your 14-tile turn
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

  function handlePinInspection(info: TileInspection) {
    setPinnedInspection((prev) =>
      prev &&
      prev.code === info.code &&
      prev.sourceLabel === info.sourceLabel
        ? null
        : info
    );
  }

  function handleTileTap(tile: VirtualTile) {
    if (!isMyTurnToDiscard) {
      handlePinInspection({ code: tile.code, sourceLabel: 'In your hand' });
      return;
    }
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

  const botSpeedLabel =
    botSpeed === 'fast' ? '2×' : botSpeed === 'slow' ? 'Slow' : '1×';

  const activeTenpaiList =
    postDiscardWaitingTiles.length > 0 ? postDiscardWaitingTiles : waitingTiles;
  const isPostDiscardPreview = postDiscardWaitingTiles.length > 0;
  const isMatchedCalloutFlower =
    activeCallout?.kind === 'flower' &&
    Boolean(activeCallout.tileCode) &&
    isSeatMatchedBonusTile(
      activeCallout.tileCode!,
      state.seats[activeCallout.seat].seatWind,
      state.config.variant
    );
  const calloutMeta = activeCallout
    ? isMatchedCalloutFlower &&
      activeCallout.tileCode &&
      isBonusTileCode(activeCallout.tileCode)
      ? BONUS_TILE_META[activeCallout.tileCode].kind === 'season'
        ? {
            zh: '正季',
            label: `SEAT SEASON (+1 ${unit})`,
            badgeCls:
              'border-amber-200 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950',
          }
        : {
            zh: '正花',
            label: `SEAT FLOWER (+1 ${unit})`,
            badgeCls:
              'border-amber-200 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950',
          }
      : CALLOUT_META[activeCallout.kind] ?? null
    : null;

  const mobileOpponents = [
    { seat: leftSeat, idx: leftSeatIdx, tag: '← Left' },
    { seat: topSeat, idx: topSeatIdx, tag: '↑ Across' },
    { seat: rightSeat, idx: rightSeatIdx, tag: '→ Right' },
  ] as const;

  const anyMobileOpponentExpanded = mobileOpponents.some(
    ({ seat }) =>
      seat.melds.length > 0 || seat.bonuses.length > 0 || Boolean(seat.hand)
  );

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

          <button
            type="button"
            onClick={() => setShowTileTracker(true)}
            title="Live Tile Counter (remaining unseen copies)"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 text-[11px] font-extrabold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tiles</span>
          </button>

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
                seatMatched={isMatchedCalloutFlower}
                showIndex={showIndex}
              />
            )}
          </div>
        </div>
      )}

      {/* Floating Instant Bonus Payout, Emote & Chat Preview Toasts */}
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
      <div className="relative flex min-h-0 flex-1">
        <main className="relative mx-auto flex w-full min-w-0 max-w-7xl flex-1 flex-col justify-between gap-2 px-2 py-2 sm:gap-2.5 sm:px-3.5 sm:py-2.5">
          {/* ================================================================
              MOBILE LAYOUT (< md): Opponents w/ Always-Visible Melds + Central Pond
             ================================================================ */}
          <div className="flex flex-1 flex-col gap-2 md:hidden">
            <div
              className={
                anyMobileOpponentExpanded
                  ? 'flex flex-col gap-1.5'
                  : 'grid grid-cols-3 gap-1.5'
              }
            >
              {mobileOpponents.map(({ seat, idx, tag }) => (
                <OpponentSeatPanel
                  key={idx}
                  seat={seat}
                  variant={state.config.variant}
                  unit={unit}
                  directionTag={tag}
                  isTurn={state.turnSeat === idx}
                  isSpectatorInteractive={isSpectator}
                  showIndex={showIndex}
                  activeRadarCode={activeRadarCode}
                  layout="mobile"
                  onFocusSeat={() => setFocusedSpectatorSeat(idx)}
                  onInspectTile={setHoveredInspection}
                  onPinTile={handlePinInspection}
                />
              ))}
            </div>

            <div className="flex-1">
              <CentralDiscardPond
                state={state}
                entries={centralDiscards}
                turnRemainingSec={turnRemainingSec}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                activeInspection={activeInspection}
                activeBreakdown={activeBreakdown}
                isPinned={Boolean(pinnedInspection && !hoveredInspection)}
                onOpenTileTracker={() => setShowTileTracker(true)}
                onInspectTile={setHoveredInspection}
                onPinTile={handlePinInspection}
                onClearPin={() => setPinnedInspection(null)}
              />
            </div>
          </div>

          {/* ================================================================
              DESKTOP / TABLET / LAPTOP LAYOUT (md+):
              4-Sided Compass Seats w/ Dedicated Meld Trays + Unified Center Pond
             ================================================================ */}
          <div className="hidden flex-1 flex-col justify-between gap-2.5 md:flex">
            {/* Top Seat (Across) */}
            <div className="mx-auto w-full max-w-3xl">
              <OpponentSeatPanel
                seat={topSeat}
                variant={state.config.variant}
                unit={unit}
                directionTag="Across · 对家"
                isTurn={state.turnSeat === topSeatIdx}
                isSpectatorInteractive={isSpectator}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                layout="top"
                onFocusSeat={() => setFocusedSpectatorSeat(topSeatIdx)}
                onInspectTile={setHoveredInspection}
                onPinTile={handlePinInspection}
              />
            </div>

            {/* 3-Column Arena: Left Melds | Unified Central Discard Pond | Right Melds */}
            <div className="grid flex-1 grid-cols-[minmax(185px,230px)_minmax(0,1fr)_minmax(185px,230px)] items-stretch gap-2.5 lg:grid-cols-[245px_minmax(0,1fr)_245px] lg:gap-3">
              <OpponentSeatPanel
                seat={leftSeat}
                variant={state.config.variant}
                unit={unit}
                directionTag="Left · 上家 (Feeds Chow)"
                isTurn={state.turnSeat === leftSeatIdx}
                isSpectatorInteractive={isSpectator}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                layout="side"
                onFocusSeat={() => setFocusedSpectatorSeat(leftSeatIdx)}
                onInspectTile={setHoveredInspection}
                onPinTile={handlePinInspection}
              />

              <CentralDiscardPond
                state={state}
                entries={centralDiscards}
                turnRemainingSec={turnRemainingSec}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                activeInspection={activeInspection}
                activeBreakdown={activeBreakdown}
                isPinned={Boolean(pinnedInspection && !hoveredInspection)}
                onOpenTileTracker={() => setShowTileTracker(true)}
                onInspectTile={setHoveredInspection}
                onPinTile={handlePinInspection}
                onClearPin={() => setPinnedInspection(null)}
              />

              <OpponentSeatPanel
                seat={rightSeat}
                variant={state.config.variant}
                unit={unit}
                directionTag="Right · 下家"
                isTurn={state.turnSeat === rightSeatIdx}
                isSpectatorInteractive={isSpectator}
                showIndex={showIndex}
                activeRadarCode={activeRadarCode}
                layout="side"
                onFocusSeat={() => setFocusedSpectatorSeat(rightSeatIdx)}
                onInspectTile={setHoveredInspection}
                onPinTile={handlePinInspection}
              />
            </div>
          </div>

          {/* Floating Call Action Bar (with Large Claimed Tile Preview) */}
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

          {/* Bottom Player Dock (Your Exposed Melds & Flowers, Tenpai Hints, Hand Rail) */}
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
                      4 - (tileBreakdowns.seenTotalMap.get(w.code) ?? 0)
                    );
                    return (
                      <span
                        key={w.code}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-1.5 py-0.5"
                        title={`${w.primaryHandName} (${w.maxScore} ${unit}) · ${leftCount} left undrawn/concealed`}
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
                  {bottomSeat.player?.displayName ??
                    `Seat ${bottomSeatIdx + 1}`}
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

            {/* Your Always-Visible Exposed Melds (Chow / Pong / Kong) & Bonus Flowers */}
            {(bottomSeat.melds.length > 0 || bottomSeat.bonuses.length > 0) && (
              <div className="mb-2 border-b border-white/10 pb-2">
                <SeatMeldTray
                  seat={bottomSeat}
                  variant={state.config.variant}
                  unit={unit}
                  tileSize="sm"
                  showIndex={showIndex}
                  activeRadarCode={activeRadarCode}
                  hideConcealedOuter={isSpectator && !state.spectatorOpenHands}
                  onInspectTile={setHoveredInspection}
                  onPinTile={handlePinInspection}
                />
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
                      onMouseEnter={() =>
                        setHoveredInspection({
                          code: tile.code,
                          sourceLabel: 'In your hand',
                        })
                      }
                      onMouseLeave={() => setHoveredInspection(null)}
                    />
                  );
                })
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-1 py-1">
                  {Array.from({ length: bottomSeat.handCount }).map(
                    (_, idx) => (
                      <MahjongTile key={idx} faceDown size="md" />
                    )
                  )}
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
        seenCounts={tileBreakdowns.seenTotalMap}
        activeCode={activeRadarCode}
        showIndex={showIndex}
        wallRemaining={state.wallRemaining}
        onSelectCode={(code) =>
          setPinnedInspection({ code, sourceLabel: 'Tracked from Tile Counter' })
        }
        onClose={() => setShowTileTracker(false)}
      />
    </div>
  );
}
