import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Clock,
  Copy,
  Crown,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  MessageCircle,
  Play,
  Settings2,
  Share2,
  Shuffle,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { MahjongConfigFields } from '../MahjongConfigFields';
import { MahjongHandGuideModal } from '../MahjongHandGuideModal';
import {
  MAHJONG_WINDS,
  getHotWeekStatus,
  getMahjongVariantLabel,
  getScheduledMahjongConfig,
  getScoreUnitLabel,
} from '../../../lib/mahjong';
import type { VirtualChatMessage } from '../../../lib/mahjong/virtual';
import type {
  MahjongConfig,
  MahjongSeatIndex,
  MahjongVariant,
  VirtualClientViewState,
} from '../../../types';
import { VirtualChatPanel } from './VirtualChatPanel';

const TURN_TIMER_OPTIONS = [
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '60s' },
  { sec: 0, label: 'No Limit' },
] as const;

export function VirtualLobbyOverlay({
  state,
  currentUid,
  practiceMode = false,
  onSit,
  onLeaveSeat,
  onAddBot,
  onRemoveBot,
  onFillBots,
  onToggleReady,
  onShuffleSeats,
  onStartGame,
  onUpdateConfig,
  onToggleSpectatorOpenHands,
  onSetTurnTimer,
  onCopyInvite,
  onCancelLobby,
  chatMessages = [],
  onSendChat,
}: {
  state: VirtualClientViewState;
  currentUid: string;
  practiceMode?: boolean;
  onSit: (seatIndex: MahjongSeatIndex) => void;
  onLeaveSeat: () => void;
  onAddBot: (seatIndex: MahjongSeatIndex) => void;
  onRemoveBot: (seatIndex: MahjongSeatIndex) => void;
  onFillBots: () => void;
  onToggleReady: () => void;
  onShuffleSeats: () => void;
  onStartGame: () => void;
  onUpdateConfig: (next: MahjongConfig) => void;
  onToggleSpectatorOpenHands: (openHands: boolean) => void;
  onSetTurnTimer: (seconds: number) => void;
  onCopyInvite: (mode: 'link' | 'code') => void;
  onCancelLobby?: () => void;
  chatMessages?: VirtualChatMessage[];
  onSendChat?: (text: string) => void;
}) {
  const hotWeek = useMemo(() => getHotWeekStatus(), []);
  const [showRulesEditor, setShowRulesEditor] = useState(practiceMode);
  const [showHandGuide, setShowHandGuide] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [mobileUnreadCount, setMobileUnreadCount] = useState(0);
  const [latestIncomingMsg, setLatestIncomingMsg] =
    useState<VirtualChatMessage | null>(null);
  const mobileChatRef = useRef<HTMLDivElement | null>(null);
  const lastSeenLobbyChatIdRef = useRef<string | null>(
    chatMessages.length > 0 ? chatMessages[chatMessages.length - 1].id : null
  );

  useEffect(() => {
    if (chatMessages.length === 0) return;
    const latest = chatMessages[chatMessages.length - 1];
    if (latest.id === lastSeenLobbyChatIdRef.current) return;
    lastSeenLobbyChatIdRef.current = latest.id;
    if (latest.uid !== currentUid) {
      setMobileUnreadCount((c) => Math.min(99, c + 1));
      setLatestIncomingMsg(latest);
    }
  }, [chatMessages, currentUid]);

  function handleJumpToMobileChat() {
    setMobileUnreadCount(0);
    setLatestIncomingMsg(null);
    mobileChatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const isHost = currentUid === state.hostId;
  const mySeat = state.viewerSeat;
  const myPlayer = mySeat !== null ? state.seats[mySeat].player : null;
  const seatedCount = state.seats.filter((s) => s.player !== null).length;
  const readyCount = state.seats.filter((s) => s.player?.ready).length;
  const hasBots = state.seats.some((s) => s.player?.isBot);
  const unit = getScoreUnitLabel(state.config.variant);

  useEffect(() => {
    if (state.status !== 'countdown' || !state.countdownEndsAt) {
      setCountdownSec(null);
      return;
    }
    const update = () => {
      const rem = Math.max(
        1,
        Math.ceil((state.countdownEndsAt! - Date.now()) / 1000)
      );
      setCountdownSec(rem);
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [state.status, state.countdownEndsAt]);

  function handleVariantChange(variant: MahjongVariant) {
    if (state.config.variant === variant) return;
    const defaults = getScheduledMahjongConfig(variant).config;
    onUpdateConfig({
      ...defaults,
      startingScore: state.config.startingScore,
      pointMultiplier: state.config.pointMultiplier,
      minScore: state.config.minScore === 0 ? 0 : defaults.minScore,
    });
  }

  const showChat = Boolean(onSendChat) && !practiceMode;

  return (
    <div
      className={`mx-auto w-full px-3 py-4 sm:px-4 ${
        showChat
          ? 'grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start xl:grid-cols-[minmax(0,1fr)_350px]'
          : 'max-w-2xl'
      }`}
    >
      <div className="flex flex-col gap-3.5">
        {/* Mobile Unread Chat Jump Banner */}
        {showChat && mobileUnreadCount > 0 && latestIncomingMsg && (
          <button
            type="button"
            onClick={handleJumpToMobileChat}
            className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-400/45 bg-emerald-950/85 px-3.5 py-2 text-left text-xs text-white shadow-lg backdrop-blur-md transition hover:bg-emerald-900/90 lg:hidden"
          >
            <span className="flex min-w-0 items-center gap-2">
              <MessageCircle className="h-4 w-4 shrink-0 text-emerald-300" />
              <span className="truncate">
                <strong className="text-emerald-200">
                  {latestIncomingMsg.displayName}:
                </strong>{' '}
                {latestIncomingMsg.text}
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white">
              {mobileUnreadCount} new ↓
            </span>
          </button>
        )}
      {/* Room Header & Share Bar */}
      <section className="rounded-2xl border border-emerald-400/25 bg-slate-950/80 p-4 text-white shadow-2xl backdrop-blur-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30">
                {practiceMode ? 'Solo Practice' : 'Virtual Table'}
              </span>
              {!practiceMode && state.isPrivate && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/35">
                  <Lock className="h-3 w-3" />
                  Private
                </span>
              )}
              {hasBots && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/35">
                  <Bot className="h-3 w-3" />
                  Bot Practice (Unranked)
                </span>
              )}
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                {getMahjongVariantLabel(state.config.variant)}
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                {state.config.minScore === 0
                  ? 'Chicken Hand (0 Min)'
                  : `Min ${state.config.minScore} ${unit}`}
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                {state.config.maxCap > 0
                  ? `Cap ${state.config.maxCap} ${unit}`
                  : 'No Cap'}
              </span>
            </div>
            <h1 className="mt-1.5 truncate text-lg font-black tracking-tight">
              {state.title}
            </h1>
            <p className="text-xs text-emerald-200/80">
              Host: {state.hostName} · 4 players required to deal · Unlimited
              spectators
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHandGuide(true)}
              title="Winning Hands Guide (SG / HK / MCR)"
              aria-label="Winning Hands Guide"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Guide</span>
            </button>
            {!practiceMode && (
              <>
                <button
                  type="button"
                  onClick={() => onCopyInvite('code')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-black tracking-widest text-amber-200 transition hover:bg-amber-500/25"
                  title="Copy room code"
                >
                  <span>{state.roomCode}</span>
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onCopyInvite('link')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </button>
                {isHost && onCancelLobby && (
                  <button
                    type="button"
                    onClick={onCancelLobby}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/30"
                    title="Cancel and delete this lobby"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Cancel Lobby</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {state.status === 'countdown' && countdownSec !== null && (
          <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-amber-400/20 px-3 py-2 text-sm font-black text-amber-200 ring-1 ring-amber-400/40">
            <span>All 4 players ready — Dealing in {countdownSec}...</span>
          </div>
        )}
      </section>

      {/* 4 Wind Seats Grid */}
      <section className="rounded-2xl border border-white/15 bg-slate-950/75 p-4 text-white shadow-xl backdrop-blur-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            Table Seats ({seatedCount}/4 · {readyCount}/4 Ready)
          </div>
          {isHost && (
            <div className="flex items-center gap-1.5">
              {seatedCount < 4 && (
                <button
                  type="button"
                  onClick={onFillBots}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 transition hover:bg-amber-500/30"
                >
                  <Bot className="h-3 w-3" />
                  Fill with Bots
                </button>
              )}
              <button
                type="button"
                disabled={seatedCount < 2}
                onClick={onShuffleSeats}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-100 hover:bg-white/20 disabled:opacity-40"
              >
                <Shuffle className="h-3 w-3" />
                Shuffle
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {MAHJONG_WINDS.map((w) => {
            const seat = state.seats[w.index];
            const player = seat.player;
            const isMe = player?.uid === currentUid;
            const isSeatHost = player?.uid === state.hostId;

            return (
              <div
                key={w.id}
                className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                  player?.ready
                    ? 'border-emerald-400/60 bg-emerald-950/60'
                    : player
                    ? 'border-white/20 bg-white/10'
                    : 'border-dashed border-white/25 bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-200">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/25 text-sm text-emerald-200">
                      {w.zh}
                    </span>
                    <span>
                      {w.label}
                      {w.index === 0 ? ' (Dealer)' : ''}
                    </span>
                  </span>
                  {player && (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        player.connected ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                      title={player.connected ? 'Online' : 'Offline'}
                    />
                  )}
                </div>

                {player ? (
                  <div className="mt-2.5">
                    <div className="flex items-center gap-1.5 truncate text-sm font-extrabold text-white">
                      {isSeatHost && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      )}
                      {player.isBot && (
                        <Bot className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                      )}
                      <span className="truncate">{player.displayName}</span>
                      {isMe && (
                        <span className="rounded bg-emerald-400/25 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                          You
                        </span>
                      )}
                      {player.isBot && (
                        <span className="rounded bg-sky-400/25 px-1.5 py-0.5 text-[9px] font-black uppercase text-sky-200">
                          BOT
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span
                        className={`font-bold ${
                          player.ready ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {player.ready ? '✓ Ready' : 'Waiting...'}
                      </span>
                      {isMe && !practiceMode && (
                        <button
                          type="button"
                          onClick={onLeaveSeat}
                          className="text-[10px] font-bold text-slate-300 underline hover:text-white"
                        >
                          Spectate
                        </button>
                      )}
                      {isHost && player.isBot && (
                        <button
                          type="button"
                          onClick={() => onRemoveBot(w.index)}
                          className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                        >
                          <X className="h-2.5 w-2.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSit(w.index)}
                      className="flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-500/30"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Sit</span>
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => onAddBot(w.index)}
                        className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 text-xs font-extrabold text-sky-200 transition hover:bg-sky-500/30"
                        title={`Add Bot to ${w.label} seat`}
                      >
                        <Bot className="h-3.5 w-3.5" />
                        <span>+Bot</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Ready & Start Actions */}
        <div className="mt-3.5 flex flex-wrap gap-2">
          {myPlayer && (
            <button
              type="button"
              onClick={onToggleReady}
              className={`flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black transition ${
                myPlayer.ready
                  ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-emerald-500 text-slate-950 shadow-lg hover:bg-emerald-400'
              }`}
            >
              <Check className="h-4 w-4" />
              <span>{myPlayer.ready ? 'Ready! (Tap to Cancel)' : 'Ready Up'}</span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              disabled={seatedCount < 4}
              onClick={onStartGame}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-black text-slate-950 shadow-lg transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-4 w-4" />
              <span>
                {seatedCount < 4
                  ? `Need ${4 - seatedCount} More Player${4 - seatedCount === 1 ? '' : 's'}`
                  : 'Deal Now'}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Spectator & Host Room Options */}
      <section className="rounded-2xl border border-white/15 bg-slate-950/75 p-4 text-white shadow-xl backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Users className="h-4 w-4 text-emerald-400" />
            <span>
              Spectators ({state.spectators.length})
              {state.spectators.length > 0 &&
                `: ${state.spectators
                  .slice(0, 5)
                  .map((s) => s.displayName)
                  .join(', ')}${state.spectators.length > 5 ? '…' : ''}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isHost ? (
              <button
                type="button"
                onClick={() =>
                  onToggleSpectatorOpenHands(!state.spectatorOpenHands)
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  state.spectatorOpenHands
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/10 text-slate-200'
                }`}
              >
                {state.spectatorOpenHands ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Spectators: Open Hands
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Spectators: Public Only
                  </>
                )}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-300">
                {state.spectatorOpenHands ? (
                  <>
                    <Eye className="h-3 w-3 text-amber-300" />
                    Spectators see open hands
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3 text-slate-400" />
                    Spectators see public table
                  </>
                )}
              </span>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => setShowRulesEditor((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Settings2 className="h-3.5 w-3.5" />
                {showRulesEditor ? 'Hide Rules' : 'Edit Rules'}
              </button>
            )}
          </div>
        </div>

        {/* Turn Timer Row (Host) */}
        {isHost && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              Turn Timer
            </span>
            <div className="flex gap-1.5">
              {TURN_TIMER_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => onSetTurnTimer(opt.sec)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    state.turnTimeLimitSec === opt.sec
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Full Rules Editor */}
        {isHost && showRulesEditor && (
          <div className="mt-3 space-y-3 rounded-xl bg-white p-3 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Mahjong Rulebook
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'singapore', label: 'Singapore (Tai)' },
                    { id: 'hongkong', label: 'Hong Kong (Fan)' },
                    { id: 'mcr', label: 'China (MCR)' },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleVariantChange(v.id)}
                    className={`min-h-[38px] rounded-xl border px-2 text-xs font-extrabold transition ${
                      state.config.variant === v.id
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
            <MahjongConfigFields
              config={state.config}
              onChange={onUpdateConfig}
              hotWeek={hotWeek}
            />
          </div>
        )}
      </section>
      </div>

      {/* Live Ephemeral Lobby Chat (Docked sidebar on wide desktop/laptop, stacked card on mobile) */}
      {showChat && onSendChat && (
        <aside className="lg:sticky lg:top-4 lg:h-[calc(100dvh-5.5rem)]">
          <div className="hidden h-full lg:block">
            <VirtualChatPanel
              messages={chatMessages}
              currentUid={currentUid}
              seats={state.seats}
              onSendChat={onSendChat}
              variant="sidebar"
            />
          </div>
          <div
            ref={mobileChatRef}
            onClick={() => {
              if (mobileUnreadCount > 0) {
                setMobileUnreadCount(0);
                setLatestIncomingMsg(null);
              }
            }}
            className="lg:hidden"
          >
            <VirtualChatPanel
              messages={chatMessages}
              currentUid={currentUid}
              seats={state.seats}
              onSendChat={onSendChat}
              variant="embedded"
            />
          </div>
        </aside>
      )}

      <MahjongHandGuideModal
        open={showHandGuide}
        initialVariant={state.config.variant}
        onClose={() => setShowHandGuide(false)}
      />
    </div>
  );
}
