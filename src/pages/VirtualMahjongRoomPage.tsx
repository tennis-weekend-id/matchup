import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { VirtualHandResultModal } from '../components/mahjong/virtual/VirtualHandResultModal';
import { VirtualLobbyOverlay } from '../components/mahjong/virtual/VirtualLobbyOverlay';
import { VirtualTableBoard } from '../components/mahjong/virtual/VirtualTableBoard';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLocalVirtualMahjongRoom } from '../hooks/useLocalVirtualMahjongRoom';
import { useVirtualMahjongRoom } from '../hooks/useVirtualMahjongRoom';
import { hasBotSeats } from '../lib/mahjong/virtual';
import {
  isMahjongSoundMuted,
  playCallPromptSound,
  playChatMessageSound,
  playFlowerSound,
  playInstantBonusSound,
  playMeldCallSound,
  playTileDiscardSound,
  playTileDrawSound,
  playWinFanfareSound,
  setMahjongSoundMuted,
} from '../lib/mahjong/virtual/sounds';
import {
  cancelVirtualMahjongRoom,
  getVirtualRoomDirectoryDoc,
  syncVirtualLedgerToMeet,
  syncVirtualRoomDirectory,
  unlockVirtualMahjongRoom,
} from '../lib/mahjongVirtualService';
import { notifyPushEvent } from '../lib/pushService';
import type {
  MahjongSeatIndex,
  MahjongVariant,
  VirtualClientViewState,
  VirtualRoomDirectoryDoc,
} from '../types';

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

function parseVariantParam(raw: string | null): MahjongVariant {
  if (raw === 'hongkong' || raw === 'mcr' || raw === 'singapore') return raw;
  return 'singapore';
}

export function VirtualMahjongRoomPage({
  practiceMode = false,
}: {
  practiceMode?: boolean;
}) {
  const { roomId } = useParams<{ roomId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const toast = useToast();

  const [muted, setMuted] = useState(() => isMahjongSoundMuted());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [completeMeetOnEnd, setCompleteMeetOnEnd] = useState(true);
  const [confirmReturnLobby, setConfirmReturnLobby] = useState<{
    open: boolean;
    resetSession: boolean;
  }>({ open: false, resetSession: false });
  const [removeBotTarget, setRemoveBotTarget] =
    useState<MahjongSeatIndex | null>(null);
  const [confirmCancelLobby, setConfirmCancelLobby] = useState(false);
  const [cancellingLobby, setCancellingLobby] = useState(false);
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedCompleted, setSavedCompleted] = useState(false);
  const [resolvedMeetId, setResolvedMeetId] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [showGatePassword, setShowGatePassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [lockedRoomMeta, setLockedRoomMeta] =
    useState<VirtualRoomDirectoryDoc | null>(null);

  const practiceVariant = parseVariantParam(searchParams.get('variant'));
  const practiceAutoDeal = searchParams.get('autodeal') !== '0';

  const onlineRoom = useVirtualMahjongRoom({
    roomId: practiceMode ? undefined : roomId,
    displayName: profile?.displayName ?? 'Player',
  });

  const localRoom = useLocalVirtualMahjongRoom({
    enabled: practiceMode,
    uid: user?.uid ?? 'local-player',
    displayName: profile?.displayName ?? 'Player',
    initialVariant: practiceVariant,
    autoDeal: practiceAutoDeal,
  });

  const state = practiceMode ? localRoom.state : onlineRoom.state;
  const connectionStatus = practiceMode
    ? localRoom.connectionStatus
    : onlineRoom.connectionStatus;
  const serverError = practiceMode
    ? localRoom.serverError
    : onlineRoom.serverError;
  const clearError = practiceMode
    ? localRoom.clearError
    : onlineRoom.clearError;
  const recentEmotes = practiceMode
    ? localRoom.recentEmotes
    : onlineRoom.recentEmotes;
  const chatMessages = practiceMode
    ? localRoom.chatMessages
    : onlineRoom.chatMessages;
  const sendAction = practiceMode
    ? localRoom.sendAction
    : onlineRoom.sendAction;

  useEffect(() => {
    if (practiceMode || connectionStatus !== 'password_required' || !roomId) {
      return;
    }
    let cancelled = false;
    void getVirtualRoomDirectoryDoc(roomId)
      .then((doc) => {
        if (!cancelled) setLockedRoomMeta(doc);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [practiceMode, connectionStatus, roomId]);

  async function handleUnlockPrivateRoom(e: FormEvent) {
    e.preventDefault();
    if (!roomId || unlocking) return;
    const trimmed = passwordInput.trim();
    if (!trimmed) {
      setUnlockError('Enter the room password.');
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      await unlockVirtualMahjongRoom(roomId, trimmed);
      setPasswordInput('');
      onlineRoom.reconnect();
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'Incorrect room password.'
      );
    } finally {
      setUnlocking(false);
    }
  }

  const isBotTable = Boolean(
    state && (practiceMode || hasBotSeats(state) || state.sessionHadBots)
  );
  const effectiveMeetId = resolvedMeetId || state?.meetId || null;
  const hasRankedEvents = Boolean(
    state && !isBotTable && state.ledgerEvents.some((e) => !e.voided)
  );

  // Sound effect triggers on state diffs
  const prevDiscardRef = useRef<string | null>(null);
  const prevActionRef = useRef<string | null>(null);
  const prevMyDrawRef = useRef<string | null>(null);
  const prevInstantRef = useRef<string | null>(null);
  const prevResultRef = useRef<number | null>(null);
  const prevHadClaimRef = useRef(false);
  const prevChatIdRef = useRef<string | null>(null);
  const chatInitializedRef = useRef(false);

  // Soft audio ping when another player or spectator sends a chat message
  useEffect(() => {
    if (chatMessages.length === 0) {
      prevChatIdRef.current = null;
      return;
    }
    const latest = chatMessages[chatMessages.length - 1];
    if (!chatInitializedRef.current) {
      chatInitializedRef.current = true;
      prevChatIdRef.current = latest.id;
      return;
    }
    if (latest.id !== prevChatIdRef.current) {
      prevChatIdRef.current = latest.id;
      if (latest.uid !== (user?.uid ?? 'local-player')) {
        playChatMessageSound();
      }
    }
  }, [chatMessages, user?.uid]);

  useEffect(() => {
    if (!state) return;

    const discardKey = state.lastDiscard
      ? `${state.lastDiscard.seat}-${state.lastDiscard.tile.uid}`
      : null;
    if (discardKey && discardKey !== prevDiscardRef.current) {
      playTileDiscardSound();
    }
    prevDiscardRef.current = discardKey;

    const actionEvt = state.lastActionEvent ?? null;
    if (actionEvt && actionEvt.id !== prevActionRef.current) {
      if (actionEvt.kind === 'pong' || actionEvt.kind === 'chow') {
        playMeldCallSound(actionEvt.kind);
      } else if (
        actionEvt.kind === 'kong' ||
        actionEvt.kind === 'concealed_kong' ||
        actionEvt.kind === 'added_kong'
      ) {
        playMeldCallSound('kong');
      } else if (actionEvt.kind === 'flower') {
        playFlowerSound();
      }
      prevActionRef.current = actionEvt.id;
    }

    // Soft draw rustle when it becomes the viewer's turn with a fresh draw
    const mySeatView =
      state.viewerSeat !== null ? state.seats[state.viewerSeat] : null;
    const myDrawKey =
      state.status === 'playing' &&
      state.turnPhase === 'awaiting_action' &&
      state.turnSeat === state.viewerSeat &&
      mySeatView?.drawnTileUid !== null &&
      mySeatView?.drawnTileUid !== undefined
        ? `${state.handNumber}-${mySeatView.drawnTileUid}`
        : null;
    if (myDrawKey && myDrawKey !== prevMyDrawRef.current) {
      playTileDrawSound();
    }
    prevMyDrawRef.current = myDrawKey;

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

  // Low-frequency Firestore directory & Meet/Leaderboard sync (Spark-safe, human-only for leaderboard!)
  const lastDirSigRef = useRef<string>('');
  const lastSyncedLedgerCountRef = useRef<number>(-1);
  const lastFinalizedRef = useRef(false);
  const finalizingRef = useRef(false);
  const cancellingRef = useRef(false);

  const finalizeSessionToMeet = useCallback(
    async (
      targetState: VirtualClientViewState,
      finalizeMeetAsCompleted: boolean
    ) => {
      if (practiceMode || finalizingRef.current) return;
      finalizingRef.current = true;
      const ranked =
        !hasBotSeats(targetState) &&
        !targetState.sessionHadBots &&
        targetState.ledgerEvents.some((e) => !e.voided);
      if (ranked) {
        setSaveStatus('saving');
        setSaveError(null);
      }
      try {
        const res = await syncVirtualLedgerToMeet(targetState, {
          finalizeMeetAsCompleted,
        });
        if (res.meetId) {
          setResolvedMeetId(res.meetId);
          if (
            user?.uid === targetState.hostId &&
            res.meetId !== targetState.meetId
          ) {
            sendAction({ type: 'set_meet_id', meetId: res.meetId });
          }
        }
        if (ranked) {
          setSavedCompleted(res.completed);
          setSaveStatus('saved');
        }
        lastFinalizedRef.current = true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to save virtual session to Meet.';
        if (ranked) {
          setSaveStatus('error');
          setSaveError(msg);
          toast.error(msg);
        }
      } finally {
        finalizingRef.current = false;
      }
    },
    [practiceMode, sendAction, toast, user?.uid]
  );

  useEffect(() => {
    if (practiceMode || !state || !user?.uid || cancellingRef.current) return;

    if (state.status !== 'ended') {
      lastFinalizedRef.current = false;
      if (saveStatus !== 'idle') {
        setSaveStatus('idle');
        setSaveError(null);
      }
    }

    const hostSeat = state.seats.find((s) => s.player?.uid === state.hostId);
    const hostConnected =
      state.hostId === user.uid || Boolean(hostSeat?.player?.connected);
    const isSyncOwner =
      user.uid === state.hostId ||
      (!hostConnected && state.seats[0].player?.uid === user.uid);

    if (!isSyncOwner) return;

    const dirSig = [
      state.status,
      state.meetId ?? '',
      state.sessionNumber ?? 1,
      state.sessionHadBots ? '1' : '0',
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

    const shouldFinalize =
      state.status === 'ended' &&
      !lastFinalizedRef.current &&
      !finalizingRef.current;

    if (shouldFinalize) {
      lastSyncedLedgerCountRef.current = state.ledgerEvents.length;
      void finalizeSessionToMeet(state, completeMeetOnEnd);
      return;
    }

    // Never sync bot-assisted games to the ranked MatchUp Leaderboard / Meet Ledger!
    if (hasBotSeats(state) || state.sessionHadBots) return;

    const ledgerGrew =
      state.ledgerEvents.length > 0 &&
      state.ledgerEvents.length !== lastSyncedLedgerCountRef.current;

    if (ledgerGrew) {
      lastSyncedLedgerCountRef.current = state.ledgerEvents.length;
      void syncVirtualLedgerToMeet(state, {
        finalizeMeetAsCompleted: false,
      })
        .then((res) => {
          if (res.meetId) {
            setResolvedMeetId(res.meetId);
            if (
              user.uid === state.hostId &&
              res.meetId !== state.meetId
            ) {
              sendAction({ type: 'set_meet_id', meetId: res.meetId });
            }
          }
        })
        .catch(() => {});
    }
  }, [
    practiceMode,
    state,
    user?.uid,
    completeMeetOnEnd,
    finalizeSessionToMeet,
    saveStatus,
    sendAction,
  ]);

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    setMahjongSoundMuted(next);
  }

  async function handleCopyInvite(mode: 'link' | 'code') {
    if (!state || practiceMode) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}#/mahjong/rooms/${state.roomId}`;
    const privateNote = state.isPrivate
      ? '\n(Private room — ask the host for the password)'
      : '';
    const text =
      mode === 'code'
        ? state.roomCode
        : `Join my MatchUp Virtual Mahjong room "${state.title}"!\nCode: ${state.roomCode}${privateNote}\n${shareUrl}`;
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
    if (!practiceMode && effectiveMeetId && !state?.status.startsWith('lobby')) {
      navigate(`/meets/${effectiveMeetId}?tab=matches`);
    } else {
      navigate('/mahjong/virtual');
    }
  }

  function handleReopenLobby() {
    if (!state) return;
    lastFinalizedRef.current = false;
    lastSyncedLedgerCountRef.current = -1;
    setSaveStatus('idle');
    setSaveError(null);
    setSavedCompleted(false);
    setResolvedMeetId(null);
    setCompleteMeetOnEnd(true);
    sendAction({ type: 'reopen_lobby', detachMeet: true });
    toast.success('Lobby reopened — ready for a new session!');
  }

  function handleConfirmEndSession() {
    if (!state) return;
    setConfirmEnd(false);
    sendAction({ type: 'end_session' });
    if (!practiceMode) {
      void finalizeSessionToMeet(state, completeMeetOnEnd);
    }
  }

  function handleSendRoomChat(text: string) {
    const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!cleaned) return;
    const sent = sendAction({ type: 'chat', text: cleaned });
    if (!sent || practiceMode || !state || !user) return;

    const recipientSet = new Set<string>();
    for (const s of state.seats) {
      if (s.player && !s.player.isBot && s.player.uid !== user.uid) {
        recipientSet.add(s.player.uid);
      }
    }
    for (const spec of state.spectators) {
      if (spec.uid && spec.uid !== user.uid) {
        recipientSet.add(spec.uid);
      }
    }
    if (recipientSet.size === 0) return;

    void notifyPushEvent(
      {
        type: 'virtual_room_chat',
        roomId: state.roomId,
        roomTitle: state.title,
        senderName: profile?.displayName ?? 'Player',
        preview: cleaned.slice(0, 140),
        recipientUids: Array.from(recipientSet),
      },
      user
    );
  }

  async function handleConfirmCancelLobby() {
    if (!state || practiceMode || cancellingLobby) return;
    cancellingRef.current = true;
    setCancellingLobby(true);
    try {
      // Notify any other clients connected to the lobby right away
      sendAction({ type: 'end_session' });
      await cancelVirtualMahjongRoom({
        roomId: state.roomId,
        meetId: state.meetId,
        handsCompleted: 0,
      });
      toast.success('Virtual Mahjong lobby cancelled.');
      setConfirmCancelLobby(false);
      navigate('/mahjong/virtual', { replace: true });
    } catch (err) {
      cancellingRef.current = false;
      toast.error(
        err instanceof Error ? err.message : 'Failed to cancel lobby.'
      );
      setCancellingLobby(false);
    }
  }

  if (!practiceMode && connectionStatus === 'unconfigured') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-5 text-center text-white">
        <WifiOff className="h-10 w-10 text-amber-400" />
        <h1 className="mt-3 text-lg font-black">Virtual Server Not Configured</h1>
        <p className="mt-1 max-w-sm text-xs text-slate-400">
          Set <code className="font-mono text-amber-300">VITE_MAHJONG_WS_URL</code>{' '}
          after deploying <code className="font-mono">workers/mahjong-worker</code>,
          or play offline in Solo vs Bots practice mode.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link
            to="/mahjong/practice?variant=singapore&autodeal=1"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-black text-slate-950"
          >
            <Bot className="h-4 w-4" />
            Solo vs Bots (Practice)
          </Link>
          <Link
            to="/mahjong/virtual"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Virtual Lobby
          </Link>
        </div>
      </div>
    );
  }

  if (!state) {
    if (!practiceMode && connectionStatus === 'password_required') {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)] px-4 py-6 text-white">
          <div className="w-full max-w-sm rounded-3xl border border-amber-400/30 bg-slate-950/85 p-5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/35">
                <Lock className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="inline-block rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                  Private Table
                </span>
                <h1 className="mt-0.5 truncate text-base font-black text-white">
                  {lockedRoomMeta?.title || 'Password Protected Room'}
                </h1>
              </div>
            </div>

            {lockedRoomMeta && (
              <p className="mt-2 text-xs text-emerald-200/80">
                Code:{' '}
                <strong className="tracking-wider text-amber-200">
                  {lockedRoomMeta.roomCode}
                </strong>{' '}
                · Host: {lockedRoomMeta.hostName}
              </p>
            )}

            <p className="mt-2.5 text-xs text-slate-300">
              Enter the room password to join a seat or spectate this table.
            </p>

            <form
              onSubmit={(e) => void handleUnlockPrivateRoom(e)}
              className="mt-4 space-y-3"
            >
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showGatePassword ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  disabled={unlocking}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (unlockError) setUnlockError(null);
                  }}
                  placeholder="Enter room password..."
                  className="h-11 w-full rounded-xl border border-white/15 bg-white/10 pl-10 pr-10 text-sm font-semibold text-white placeholder:text-slate-400 focus:border-amber-400 focus:bg-white/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowGatePassword((p) => !p)}
                  aria-label={
                    showGatePassword ? 'Hide password' : 'Show password'
                  }
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10"
                >
                  {showGatePassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {unlockError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-950/70 px-3 py-2 text-xs font-semibold text-rose-200">
                  {unlockError}
                </div>
              )}

              <button
                type="submit"
                disabled={unlocking || !passwordInput.trim()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-300 disabled:opacity-50"
              >
                {unlocking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Unlock &amp; Enter Room</span>
                  </>
                )}
              </button>
            </form>

            <Link
              to="/mahjong/virtual"
              className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-bold text-slate-200 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Virtual Lobby</span>
            </Link>
          </div>
        </div>
      );
    }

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

  const currentUid = user?.uid ?? 'local-player';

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
            {isBotTable ? (
              <Bot className="h-6 w-6 text-sky-300" />
            ) : (
              <Trophy className="h-6 w-6" />
            )}
            <h1 className="text-lg font-black">
              {isBotTable
                ? 'Practice Session Complete'
                : handsPlayed === 0
                ? 'Virtual Session Ended'
                : 'Session Complete'}
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            {state.title} · {handsPlayed} hand{handsPlayed === 1 ? '' : 's'} played
            {isBotTable && ' · Unranked bot practice'}
          </p>

          {/* Meet & Leaderboard Save Status Banner */}
          {!practiceMode && hasRankedEvents && (
            <div className="mt-3">
              {saveStatus === 'saving' ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/60 px-3 py-2 text-xs font-bold text-emerald-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Saving hands &amp; finalizing Meet...</span>
                </div>
              ) : saveStatus === 'error' ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
                  <span className="truncate font-semibold">
                    {saveError || 'Failed to save session to Meet.'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void finalizeSessionToMeet(state, completeMeetOnEnd)
                    }
                    className="shrink-0 rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-black text-white hover:bg-rose-400"
                  >
                    Retry Save
                  </button>
                </div>
              ) : saveStatus === 'saved' ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    {savedCompleted
                      ? 'Meet auto-completed & synced to Leaderboard'
                      : 'Hands synced to Meet (Meet kept open)'}
                  </span>
                </div>
              ) : null}
            </div>
          )}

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
            {practiceMode ? (
              <button
                type="button"
                onClick={handleReopenLobby}
                className="col-span-2 flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen Practice Lobby (Play Again)
              </button>
            ) : (
              <>
                {currentUid === state.hostId && (
                  <button
                    type="button"
                    disabled={saveStatus === 'saving'}
                    onClick={handleReopenLobby}
                    className="col-span-2 flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-300 disabled:opacity-55"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reopen Lobby (Play Again · {state.roomCode})
                  </button>
                )}
                {currentUid !== state.hostId && (
                  <p className="col-span-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-center text-[11px] font-semibold text-slate-300">
                    Waiting for {state.hostName} to reopen the lobby for another
                    game, or leave to browse tables.
                  </p>
                )}
                {!isBotTable && effectiveMeetId && (
                  <Link
                    to={`/meets/${effectiveMeetId}?tab=standings`}
                    className="flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-500 px-3 text-xs font-black text-slate-950 hover:bg-emerald-400"
                  >
                    View Meet Ledger
                  </Link>
                )}
                <Link
                  to="/leaderboard"
                  className={`flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-extrabold text-white hover:bg-white/20 ${
                    isBotTable || !effectiveMeetId ? 'col-span-2' : ''
                  }`}
                >
                  Leaderboard
                </Link>
              </>
            )}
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
    <div className="relative min-h-dvh">
      {/* Reconnecting / Error Banners */}
      {!practiceMode && connectionStatus === 'reconnecting' && (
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
        <div className="min-h-dvh bg-[radial-gradient(ellipse_at_center,_#166534_0%,_#064e3b_55%,_#022c22_100%)]">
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
              {practiceMode
                ? 'Solo Practice vs Bots'
                : state.viewerRole === 'player'
                ? 'Seated Player'
                : 'Watching as Spectator'}
            </span>
          </div>

          <VirtualLobbyOverlay
            state={state}
            currentUid={currentUid}
            practiceMode={practiceMode}
            onSit={(seatIndex) => sendAction({ type: 'sit', seatIndex })}
            onLeaveSeat={() => sendAction({ type: 'leave_seat' })}
            onAddBot={(seatIndex) => sendAction({ type: 'add_bot', seatIndex })}
            onRemoveBot={(seatIndex) =>
              sendAction({ type: 'remove_bot', seatIndex })
            }
            onFillBots={() => sendAction({ type: 'fill_bots' })}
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
            chatMessages={chatMessages}
            onSendChat={handleSendRoomChat}
            onCancelLobby={
              !practiceMode && currentUid === state.hostId
                ? () => setConfirmCancelLobby(true)
                : undefined
            }
          />
        </div>
      ) : (
        <VirtualTableBoard
          state={state}
          currentUid={currentUid}
          muted={muted}
          recentEmotes={recentEmotes}
          chatMessages={chatMessages}
          practiceMode={practiceMode}
          botSpeed={practiceMode ? localRoom.botSpeed : undefined}
          onCycleBotSpeed={practiceMode ? localRoom.cycleBotSpeed : undefined}
          peekBotHands={practiceMode ? localRoom.peekBotHands : undefined}
          onTogglePeekBotHands={
            practiceMode ? localRoom.togglePeekBotHands : undefined
          }
          onToggleMute={handleToggleMute}
          onLeaveRoom={handleLeaveRoom}
          onCopyCode={() => void handleCopyInvite('code')}
          onToggleSpectatorOpenHands={(openHands) =>
            sendAction({ type: 'set_spectator_open_hands', openHands })
          }
          onTogglePauseTimer={() => sendAction({ type: 'toggle_pause_timer' })}
          onReturnToLobby={() =>
            setConfirmReturnLobby({ open: true, resetSession: false })
          }
          onTakeOverBot={(seatIndex, targetUid) =>
            sendAction({ type: 'take_over_bot', seatIndex, targetUid })
          }
          onRemoveBotInGame={(seatIndex) => setRemoveBotTarget(seatIndex)}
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
          onSendChat={handleSendRoomChat}
        />
      )}

      {state.status === 'hand_result' && (
        <VirtualHandResultModal
          state={state}
          currentUid={currentUid}
          practiceMode={practiceMode}
          onReadyNextHand={() => sendAction({ type: 'ready_next_hand' })}
          onReturnToLobby={(resetSession = false) =>
            setConfirmReturnLobby({ open: true, resetSession })
          }
          onTakeOverBot={(seatIndex, targetUid) =>
            sendAction({ type: 'take_over_bot', seatIndex, targetUid })
          }
          onRemoveBotInGame={(seatIndex) => setRemoveBotTarget(seatIndex)}
          onEndSession={() => setConfirmEnd(true)}
        />
      )}

      <ConfirmModal
        open={confirmEnd}
        title={
          isBotTable
            ? 'End Practice Session?'
            : 'End Virtual Mahjong Session?'
        }
        message={
          isBotTable
            ? 'This ends the current bot practice session and shows the final summary. You can reopen the lobby anytime to play again.'
            : hasRankedEvents
            ? 'This finishes the current session and saves all completed hands to MatchUp History & Leaderboard. You can still reopen this room lobby anytime for a new session.'
            : 'No hands have been completed yet. Ending will show the summary screen without creating a Meet. You can reopen the lobby anytime.'
        }
        confirmLabel={
          isBotTable
            ? 'End Practice'
            : hasRankedEvents
            ? 'End & Save Session'
            : 'End Session'
        }
        tone="danger"
        onConfirm={handleConfirmEndSession}
        onCancel={() => setConfirmEnd(false)}
      >
        {!practiceMode && hasRankedEvents && state.meetId && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/70">
            <input
              type="checkbox"
              checked={completeMeetOnEnd}
              onChange={(e) => setCompleteMeetOnEnd(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100">
                Also mark linked Meet as Completed
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Uncheck if other tables are still playing in this Meet.
              </div>
            </div>
          </label>
        )}
      </ConfirmModal>

      <ConfirmModal
        open={confirmReturnLobby.open}
        title={
          confirmReturnLobby.resetSession
            ? 'Start Fresh Ranked Session?'
            : 'Return to Room Lobby?'
        }
        message={
          confirmReturnLobby.resetSession
            ? 'This clears the unranked bot warmup scores and returns all 4 human players to the lobby so you can deal a fresh ranked session.'
            : state.status === 'playing'
            ? 'This aborts the current unfinished hand and returns everyone to the room lobby so you can swap seats, add/remove bots, or adjust settings without closing the room.'
            : 'Returns everyone to the room lobby so you can swap seats or adjust bots without closing the room.'
        }
        confirmLabel={
          confirmReturnLobby.resetSession
            ? 'Reset & Open Lobby'
            : 'Return to Lobby'
        }
        tone="primary"
        onConfirm={() => {
          const reset = confirmReturnLobby.resetSession;
          setConfirmReturnLobby({ open: false, resetSession: false });
          sendAction({ type: 'return_to_lobby', resetSession: reset });
        }}
        onCancel={() =>
          setConfirmReturnLobby({ open: false, resetSession: false })
        }
      />

      <ConfirmModal
        open={removeBotTarget !== null}
        title="Remove Bot & Return to Lobby?"
        message={
          removeBotTarget !== null
            ? `Remove ${
                state.seats[removeBotTarget]?.player?.displayName ?? 'this bot'
              }? The current hand will stop and all remaining players will return to the room lobby with that seat open for a friend to join.`
            : ''
        }
        confirmLabel="Remove Bot"
        tone="danger"
        onConfirm={() => {
          if (removeBotTarget !== null) {
            sendAction({ type: 'remove_bot', seatIndex: removeBotTarget });
          }
          setRemoveBotTarget(null);
        }}
        onCancel={() => setRemoveBotTarget(null)}
      />

      <ConfirmModal
        open={confirmCancelLobby}
        title="Cancel & Delete Lobby?"
        message="This immediately closes the virtual room and removes it from Live Virtual Tables. Any empty auto-created virtual meet will also be cleaned up."
        confirmLabel={cancellingLobby ? 'Cancelling...' : 'Cancel Lobby'}
        tone="danger"
        busy={cancellingLobby}
        onConfirm={() => void handleConfirmCancelLobby()}
        onCancel={() => setConfirmCancelLobby(false)}
      />
    </div>
  );
}
