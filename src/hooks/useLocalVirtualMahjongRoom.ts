import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getScheduledMahjongConfig } from '../lib/mahjong';
import {
  applyVirtualAction,
  createInitialVirtualRoomState,
  dealNewHand,
  handleTimerExpired,
  hasPendingBotAction,
  projectRoomStateForClient,
  stepNextBotAction,
  type VirtualChatMessage,
  type VirtualClientAction,
  type VirtualEmoteEvent,
  type VirtualRoomServerState,
} from '../lib/mahjong/virtual';
import type { MahjongVariant, VirtualClientViewState } from '../types';

export type BotSpeedMode = 'slow' | 'normal' | 'fast';

const BOT_TURN_DELAY_MS: Record<BotSpeedMode, number> = {
  slow: 1350,
  normal: 780,
  fast: 300,
};

const BOT_CLAIM_DELAY_MS: Record<BotSpeedMode, number> = {
  slow: 900,
  normal: 480,
  fast: 200,
};

export function buildInitialPracticeState(params: {
  uid: string;
  displayName: string;
  variant: MahjongVariant;
  autoDeal: boolean;
  now?: number;
}): VirtualRoomServerState {
  const now = params.now ?? Date.now();
  let state = createInitialVirtualRoomState({
    roomId: 'local-practice',
    roomCode: 'SOLO',
    title: 'Solo Practice vs Bots',
    meetId: null,
    tableId: 'practice-1',
    hostId: params.uid,
    hostName: params.displayName,
    config: getScheduledMahjongConfig(params.variant, now).config,
    spectatorOpenHands: false,
    turnTimeLimitSec: 0,
    claimTimeLimitSec: 12,
    autoSitHost: true,
    now,
  });

  state = applyVirtualAction(
    state,
    { uid: params.uid, displayName: params.displayName },
    { type: 'fill_bots' },
    now + 1
  ).state;

  if (params.autoDeal) {
    state = dealNewHand(state, now + 2).state;
  }

  return state;
}

export function useLocalVirtualMahjongRoom(params: {
  enabled: boolean;
  uid: string;
  displayName: string;
  initialVariant: MahjongVariant;
  autoDeal: boolean;
}) {
  const { enabled, uid, displayName, initialVariant, autoDeal } = params;

  const [serverState, setServerState] = useState<VirtualRoomServerState | null>(
    () =>
      enabled
        ? buildInitialPracticeState({
            uid: uid || 'local-player',
            displayName: displayName || 'Player',
            variant: initialVariant,
            autoDeal,
          })
        : null
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [recentEmotes, setRecentEmotes] = useState<VirtualEmoteEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<VirtualChatMessage[]>([]);
  const [botSpeed, setBotSpeed] = useState<BotSpeedMode>('normal');
  const [peekBotHands, setPeekBotHands] = useState(false);

  const actorUid = uid || 'local-player';
  const actorName = displayName || 'Player';
  const initKeyRef = useRef<string>('');

  // Re-initialize only when practice mode is freshly entered or variant changes from URL
  useEffect(() => {
    if (!enabled) {
      setServerState(null);
      initKeyRef.current = '';
      return;
    }
    const key = `${actorUid}|${initialVariant}|${autoDeal ? '1' : '0'}`;
    if (initKeyRef.current === key && serverState) return;
    initKeyRef.current = key;
    setServerState(
      buildInitialPracticeState({
        uid: actorUid,
        displayName: actorName,
        variant: initialVariant,
        autoDeal,
      })
    );
    setServerError(null);
    setChatMessages([]);
  }, [enabled, actorUid, actorName, initialVariant, autoDeal, serverState]);

  // Drive countdowns, bot actions, and claim/turn deadlines
  useEffect(() => {
    if (!enabled || !serverState) return;

    const now = Date.now();

    if (serverState.status === 'countdown' && serverState.countdownEndsAt) {
      const delay = Math.max(50, serverState.countdownEndsAt - now);
      const id = window.setTimeout(() => {
        setServerState((prev) =>
          prev && prev.status === 'countdown'
            ? handleTimerExpired(prev, Date.now()).state
            : prev
        );
      }, delay);
      return () => window.clearTimeout(id);
    }

    if (serverState.status !== 'playing' || serverState.timerPaused) return;

    if (hasPendingBotAction(serverState)) {
      const isClaim =
        serverState.turnPhase === 'claim_window' ||
        serverState.turnPhase === 'rob_kong_window';
      const delay = isClaim
        ? BOT_CLAIM_DELAY_MS[botSpeed]
        : BOT_TURN_DELAY_MS[botSpeed];
      const id = window.setTimeout(() => {
        setServerState((prev) => {
          if (!prev || !hasPendingBotAction(prev)) return prev;
          return stepNextBotAction(prev, Date.now()).state;
        });
      }, delay);
      return () => window.clearTimeout(id);
    }

    if (serverState.phaseDeadlineAt) {
      const delay = Math.max(50, serverState.phaseDeadlineAt - now);
      const id = window.setTimeout(() => {
        setServerState((prev) => {
          if (
            !prev ||
            prev.status !== 'playing' ||
            prev.timerPaused ||
            !prev.phaseDeadlineAt
          ) {
            return prev;
          }
          return handleTimerExpired(prev, Date.now()).state;
        });
      }, delay);
      return () => window.clearTimeout(id);
    }
  }, [enabled, serverState, botSpeed]);

  const viewState = useMemo<VirtualClientViewState | null>(() => {
    if (!enabled || !serverState) return null;
    const projected = projectRoomStateForClient(serverState, actorUid);
    if (!peekBotHands) return projected;

    return {
      ...projected,
      seats: projected.seats.map((seat, idx) =>
        seat.player?.isBot
          ? {
              ...seat,
              hand: serverState.seats[idx].hand.map((t) => ({ ...t })),
              drawnTileUid: serverState.seats[idx].drawnTileUid,
            }
          : seat
      ) as VirtualClientViewState['seats'],
    };
  }, [enabled, serverState, actorUid, peekBotHands]);

  const sendAction = useCallback(
    (action: VirtualClientAction) => {
      if (!enabled) return false;
      if (action.type === 'ping') return true;
      if (action.type === 'emote') {
        const seatIdx =
          serverState?.seats.find((s) => s.player?.uid === actorUid)
            ?.seatIndex ?? null;
        const emote: VirtualEmoteEvent = {
          uid: actorUid,
          displayName: actorName,
          seatIndex: seatIdx,
          emoji: action.emoji,
          sentAt: Date.now(),
        };
        setRecentEmotes((prev) => [...prev.slice(-7), emote]);
        window.setTimeout(() => {
          setRecentEmotes((prev) =>
            prev.filter((e) => e.sentAt !== emote.sentAt)
          );
        }, 3200);
        return true;
      }

      if (action.type === 'chat') {
        const cleaned = action.text.replace(/\s+/g, ' ').trim().slice(0, 240);
        if (!cleaned) return true;
        const seatIdx =
          serverState?.seats.find((s) => s.player?.uid === actorUid)
            ?.seatIndex ?? null;
        const now = Date.now();
        const chatMsg: VirtualChatMessage = {
          id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
          uid: actorUid,
          displayName: actorName,
          seatIndex: seatIdx,
          text: cleaned,
          sentAt: now,
        };
        setChatMessages((prev) => [...prev.slice(-59), chatMsg]);
        return true;
      }

      if (action.type === 'end_session') {
        setChatMessages([]);
      }

      setServerError(null);
      setServerState((prev) => {
        if (!prev) return prev;
        const res = applyVirtualAction(
          prev,
          { uid: actorUid, displayName: actorName },
          action,
          Date.now()
        );
        if (res.error) {
          setServerError(res.error);
          return prev;
        }
        return res.state;
      });
      return true;
    },
    [enabled, serverState, actorUid, actorName]
  );

  const cycleBotSpeed = useCallback(() => {
    setBotSpeed((prev) =>
      prev === 'normal' ? 'fast' : prev === 'fast' ? 'slow' : 'normal'
    );
  }, []);

  const togglePeekBotHands = useCallback(() => {
    setPeekBotHands((prev) => !prev);
  }, []);

  const clearError = useCallback(() => setServerError(null), []);

  return {
    state: viewState,
    connectionStatus: 'connected' as const,
    serverError,
    clearError,
    recentEmotes,
    chatMessages,
    sendAction,
    botSpeed,
    cycleBotSpeed,
    peekBotHands,
    togglePeekBotHands,
  };
}
