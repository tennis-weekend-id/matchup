import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  RefreshCw,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { VirtualHandResultModal } from '../components/mahjong/virtual/VirtualHandResultModal';
import { VirtualLobbyOverlay } from '../components/mahjong/virtual/VirtualLobbyOverlay';
import { VirtualTableBoard } from '../components/mahjong/virtual/VirtualTableBoard';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useVirtualMahjongRoom } from '../hooks/useVirtualMahjongRoom';
import {
  isMahjongSoundMuted,
  playCallPromptSound,
  playInstantBonusSound,
  playTileDiscardSound,
  playWinFanfareSound,
  setMahjongSoundMuted,
} from '../lib/mahjong/virtual/sounds';
import {
  syncVirtualLedgerToMeet,
  syncVirtualRoomDirectory,
} from '../lib/mahjongVirtualService';

async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

export function VirtualMahjongRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const toast = useToast();

  const [muted, setMuted] = useState(() => isMahjongSoundMuted());
  const [confirmEnd, setConfirmEnd] = useState(false);

  const {
    state,
    connectionStatus,
    serverError,
    clearError,
    recentEmotes,
    sendAction,
  } = useVirtualMahjongRoom({
    roomId,
    displayName: profile?.displayName ?? 'Player',
  });

  // Sound effect triggers on state diffs
  const prevDiscardRef = useRef<string | null>(null);
  const prevInstantRef = useRef<string | null>(null);
  const prevResultRef = useRef<number | null>(null);
  const prevHadClaimRef = useRef(false);

  useEffect(() => {
    if (!state) return;

    const discardKey = state.lastDiscard
      ? `${state.lastDiscard.seat}-${state.lastDiscard.tile.uid}`
      : null;
    if (discardKey && discardKey !== prevDiscardRef.current) {
      playTileDiscardSound();
    }
    prevDiscardRef.current = discardKey;

    const instantKey = state.lastInstantNotice?.id ?? null;
    if (instantKey && instantKey !== prevInstantRef.current) {
      playInstantBonusSound();
    }
    prevInstantRef.current = instantKey;

    const hasClaimPrompt = Boolean(state.myClaimOptions && !state.mySubmittedClaim);
    if (hasClaimPrompt && !prevHadClaimRef.current) {
      playCallPromptSound();
    }
    prevHadClaimRef.current = hasClaimPrompt;

    const resultHand =
      state.status === 'hand_result' ? state.lastHandResult?.handNumber ?? null : null;
    if (
      resultHand !== null &&
      resultHand !== prevResultRef.current &&
      state.lastHandResult?.outcome === 'win'
    ) {
      playWinFanfareSound();
    }
    prevResultRef.current = resultHand;
  }, [state]);

  // Low-frequency Firestore directory & Meet/Leaderboard sync (Spark-safe!)
  const lastDirSigRef = useRef<string>('');
  const lastSyncedLedgerCountRef = useRef<number>(-1);
  const lastFinalizedRef = useRef(false);

  useEffect(() => {
    if (!state || !user?.uid) return;

    // Only the Host (or East seat fallback if Host is offline) writes to Firestore
    const hostSeat = state.seats.find((s) => s.player?.uid === state.hostId);
    const hostConnected =
      state.hostId === user.uid || Boolean(hostSeat?.player?.connected);
    const isSyncOwner =
      user.uid === state.hostId ||
      (!hostConnected && state.seats[0].player?.uid === user.uid);

    if (!isSyncOwner) return;

    const dirSig = [
      state.status,
      state.config.variant,
      state.config.minScore,
      state.config.maxCap,
      state.spectatorOpenHands ? '1' : '0',
      state.turnTimeLimitSec,
      state.seats.map((s) => s.player?.uid ?? '_').join(','),
      state.spectators.length,
      state.roundNumber,
      state.tableWind,
      state.ledgerEvents.length,
    ].join('|');

    if (dirSig !== lastDirSigRef.current) {
      lastDirSigRef.current = dirSig;
      void syncVirtualRoomDirectory(state).catch(() => {});
    }

    const shouldFinalize = state.status === 'ended' && !lastFinalizedRef.current;
    const ledgerGrew =
      state.ledgerEvents.length > 0 &&
      state.ledgerEvents.length !== lastSyncedLedgerCountRef.current;

    if (ledgerGrew || shouldFinalize) {
      lastSyncedLedgerCountRef.current = state.ledgerEvents.length;
      if (shouldFinalize) lastFinalizedRef.current = true;
      void syncVirtualLedgerToMeet(state, {
        finalizeMeetAsCompleted: shouldFinalize,
      }).catch(() => {});
    }
  }, [state, user?.uid]);

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    setMahjongSoundMuted(next);
  }

  async function handleCopyInvite(mode: 'link' | 'code') {
    if (!state) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}#/mahjong/rooms/${state.roomId}`;
    const text =
      mode === 'code'
        ? state.roomCode
        : `Join my MatchUp Virtual Mahjong room "${state.title}"!\nCode: ${state.roomCode}\n${shareUrl}`;
    try {
      await copyText(text);
      toast.success(
        mode === 'code'
          ? `Copied code ${state.roomCode}`
          : 'Copied room invite link!'
      );
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  }

  function handleLeaveRoom() {
    if (state?.meetId && !state.status.startsWith('lobby')) {
      navigate(`/meets/${state.meetId}?tab=matches`);
    } else {
      navigate('/mahjong/virtual');
    }
  }

  if (connectionStatus === 'unconfigured') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-5 text-center text-white">
        <WifiOff className="h-10 w-10 text-amber-400" />
        <h1 className="mt-3 text-lg font-black">Virtual Server Not Configured</h1>
        <p className="mt-1 max-w-sm text-xs text-slate-400">
          Set <code className="font-mono text-amber-300">VITE_MAHJONG_WS_URL</code>{' '}
          after deploying <code className="font-mono">workers/mahjong-worker</code>.
        </p>
        <Link
          to="/mahjong/virtual"
          className="mt-5 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Virtual Lobby
        </Link>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-emerald-950 px-5 text-center text-white">
        {connectionStatus === 'disconnected' ? (
          <>
            <AlertTriangle className="h-10 w-10 text-rose-400" />
            <h1 className="mt-3 text-lg font-black">Unable to Join Room</h1>
            <p className="mt-1 text-xs text-slate-300">
              {serverError || 'This room may have closed or does not exist.'}
            </p>
            <Link
              to="/mahjong/virtual"
              className="mt-5 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-black text-slate-950"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Virtual Lobby
            </Link>
          </>
        ) : (
          <>
            <Loader2 className="h-9 w-9 animate-spin text-emerald-400" />
            <p className="mt-3 text-sm font-extrabold">
              Connecting to Virtual Mahjong Table...
            </p>
            <p className="mt-1 text-xs text-emerald-200/70">
              Syncing encrypted seat view
            </p>
          </>
        )}
      </div>
    );
  }

  const currentUid = user?.uid ?? '';

  // Session Ended Summary Screen
  if (state.status === 'ended') {
    const rankedSeats = [...state.seats].sort(
      (a, b) => b.netPoints - a.netPoints
    );
    const handsPlayed = state.ledgerEvents.filter(
      (e) => e.type === 'win' || e.type === 'draw'
    ).length;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)] p-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-emerald-400/30 bg-slate-950/85 p-5 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-2 text-amber-300">
            <Trophy className="h-6 w-6" />
            <h1 className="text-lg font-black">Session Saved to Leaderboard</h1>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            {state.title} · {handsPlayed} hand{handsPlayed === 1 ? '' : 's'} played
          </p>

          <div className="mt-4 space-y-2">
            {rankedSeats.map((s, idx) => (
              <div
                key={s.seatIndex}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-black text-emerald-300">
                    #{idx + 1}
                  </span>
                  <span className="text-sm font-extrabold">
                    {s.player?.displayName ?? `Seat ${s.seatIndex + 1}`}
                  </span>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black tabular-nums">
                    {s.score}
                  </div>
                  <div
                    className={`text-[11px] font-bold tabular-nums ${
                      s.netPoints > 0
                        ? 'text-emerald-400'
                        : s.netPoints < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {s.netPoints > 0 ? `+${s.netPoints}` : s.netPoints}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            {state.meetId && (
              <Link
                to={`/meets/${state.meetId}?tab=standings`}
                className="flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-500 px-3 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                View Meet Ledger
              </Link>
            )}
            <Link
              to="/leaderboard"
              className="flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-extrabold text-white hover:bg-white/20"
            >
              Leaderboard
            </Link>
            <Link
              to="/mahjong/virtual"
              className="col-span-2 flex min-h-[42px] items-center justify-center rounded-xl border border-white/10 text-xs font-bold text-slate-300 hover:bg-white/10"
            >
              Back to Virtual Mahjong Lobby
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen">
      {/* Reconnecting / Error Banners */}
      {connectionStatus === 'reconnecting' && (
        <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Connection interrupted — reconnecting...</span>
        </div>
      )}

      {serverError && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-rose-400/50 bg-rose-950/95 px-4 py-2 text-xs font-bold text-rose-100 shadow-2xl">
          <span>{serverError}</span>
          <button
            type="button"
            onClick={clearError}
            className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] hover:bg-white/25"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Lobby or Live Table */}
      {state.status === 'lobby' || state.status === 'countdown' ? (
        <div className="min-h-screen bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)]">
          <div className="flex items-center justify-between border-b border-white/10 bg-slate-950/50 px-3 py-2 text-white backdrop-blur-md">
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Lobby</span>
            </button>
            <span className="text-xs font-bold text-emerald-200">
              {state.viewerRole === 'player'
                ? 'Seated Player'
                : 'Watching as Spectator'}
            </span>
          </div>

          <VirtualLobbyOverlay
            state={state}
            currentUid={currentUid}
            onSit={(seatIndex) => sendAction({ type: 'sit', seatIndex })}
            onLeaveSeat={() => sendAction({ type: 'leave_seat' })}
            onToggleReady={() => sendAction({ type: 'toggle_ready' })}
            onShuffleSeats={() => sendAction({ type: 'shuffle_seats' })}
            onStartGame={() => sendAction({ type: 'start_game' })}
            onUpdateConfig={(config) =>
              sendAction({ type: 'update_config', config })
            }
            onToggleSpectatorOpenHands={(openHands) =>
              sendAction({ type: 'set_spectator_open_hands', openHands })
            }
            onSetTurnTimer={(seconds) =>
              sendAction({ type: 'set_turn_timer', seconds })
            }
            onCopyInvite={handleCopyInvite}
          />
        </div>
      ) : (
        <VirtualTableBoard
          state={state}
          currentUid={currentUid}
          muted={muted}
          recentEmotes={recentEmotes}
          onToggleMute={handleToggleMute}
          onLeaveRoom={handleLeaveRoom}
          onCopyCode={() => void handleCopyInvite('code')}
          onToggleSpectatorOpenHands={(openHands) =>
            sendAction({ type: 'set_spectator_open_hands', openHands })
          }
          onTogglePauseTimer={() => sendAction({ type: 'toggle_pause_timer' })}
          onEndSession={() => setConfirmEnd(true)}
          onDiscard={(tileUid) => sendAction({ type: 'discard', tileUid })}
          onSelfDrawHu={() => sendAction({ type: 'self_draw_hu' })}
          onConcealedKong={(tileCode) =>
            sendAction({ type: 'concealed_kong', tileCode })
          }
          onAddedKong={(tileCode) =>
            sendAction({ type: 'added_kong', tileCode })
          }
          onClaim={(claimType, chowTileUids) =>
            sendAction({ type: 'claim', claimType, chowTileUids })
          }
          onSendEmote={(emoji) => sendAction({ type: 'emote', emoji })}
        />
      )}

      {state.status === 'hand_result' && (
        <VirtualHandResultModal
          state={state}
          currentUid={currentUid}
          onReadyNextHand={() => sendAction({ type: 'ready_next_hand' })}
          onEndSession={() => setConfirmEnd(true)}
        />
      )}

      <ConfirmModal
        open={confirmEnd}
        title="End Virtual Mahjong Session?"
        message="This closes the virtual table and finalizes all completed hands onto the MatchUp Mahjong Leaderboard and History."
        confirmLabel="End & Save Session"
        tone="danger"
        onConfirm={() => {
          setConfirmEnd(false);
          sendAction({ type: 'end_session' });
        }}
        onCancel={() => setConfirmEnd(false)}
      />
    </div>
  );
}
