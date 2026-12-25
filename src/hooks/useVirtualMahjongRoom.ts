import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import {
  getMahjongWorkerBaseUrl,
  toWebSocketUrl,
} from '../lib/mahjongVirtualService';
import {
  WS_CLOSE_PASSWORD_REQUIRED,
  type VirtualChatMessage,
  type VirtualClientAction,
  type VirtualEmoteEvent,
  type VirtualServerMessage,
} from '../lib/mahjong/virtual';
import type { VirtualClientViewState } from '../types';

export type VirtualConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'password_required'
  | 'disconnected'
  | 'unconfigured';

export function useVirtualMahjongRoom(params: {
  roomId: string | undefined;
  displayName: string;
}) {
  const { roomId, displayName } = params;
  const [state, setState] = useState<VirtualClientViewState | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<VirtualConnectionStatus>('connecting');
  const [serverError, setServerError] = useState<string | null>(null);
  const [recentEmotes, setRecentEmotes] = useState<VirtualEmoteEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<VirtualChatMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const disposedRef = useRef(false);
  const passwordRequiredRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(async () => {
    if (disposedRef.current || !roomId) return;
    const workerBase = getMahjongWorkerBaseUrl();
    if (!workerBase) {
      setConnectionStatus('unconfigured');
      return;
    }

    const currentUser = auth?.currentUser;
    if (!currentUser) {
      setConnectionStatus('disconnected');
      setServerError('Please sign in to connect to this room.');
      return;
    }

    try {
      const token = await currentUser.getIdToken();
      if (disposedRef.current) return;

      const wsUrl = toWebSocketUrl(
        workerBase,
        `/rooms/${encodeURIComponent(roomId)}/ws?token=${encodeURIComponent(
          token
        )}&name=${encodeURIComponent(displayName || 'Player')}`
      );

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposedRef.current) {
          ws.close();
          return;
        }
        retryCountRef.current = 0;
        setConnectionStatus('connected');
        setServerError(null);

        clearTimers();
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        let msg: VirtualServerMessage;
        try {
          msg = JSON.parse(event.data) as VirtualServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'state') {
          setState(msg.state);
          if (msg.state.status === 'ended') {
            setChatMessages([]);
          }
        } else if (msg.type === 'error') {
          setServerError(msg.message);
        } else if (msg.type === 'emote') {
          setRecentEmotes((prev) => [...prev.slice(-7), msg.emote]);
          window.setTimeout(() => {
            setRecentEmotes((prev) =>
              prev.filter((e) => e.sentAt !== msg.emote.sentAt)
            );
          }, 3200);
        } else if (msg.type === 'chat_history') {
          setChatMessages(msg.messages.slice(-60));
        } else if (msg.type === 'chat') {
          setChatMessages((prev) =>
            prev.some((m) => m.id === msg.message.id)
              ? prev
              : [...prev.slice(-59), msg.message]
          );
        }
      };

      ws.onclose = (ev) => {
        clearTimers();
        if (disposedRef.current) return;
        if (ev.code === WS_CLOSE_PASSWORD_REQUIRED) {
          passwordRequiredRef.current = true;
          setConnectionStatus('password_required');
          setServerError(null);
          return;
        }
        if (ev.code === 4404 || ev.code === 1008) {
          setConnectionStatus('disconnected');
          setServerError('Room not found or closed.');
          return;
        }
        setConnectionStatus('reconnecting');
        const delayMs = Math.min(
          10000,
          1000 * Math.pow(1.6, retryCountRef.current)
        );
        retryCountRef.current += 1;
        retryTimerRef.current = window.setTimeout(() => {
          void connect();
        }, delayMs);
      };

      ws.onerror = () => {
        // onclose will trigger reconnect
      };
    } catch (err) {
      setConnectionStatus('reconnecting');
      setServerError(
        err instanceof Error ? err.message : 'Failed to connect.'
      );
    }
  }, [roomId, displayName, clearTimers]);

  useEffect(() => {
    disposedRef.current = false;
    passwordRequiredRef.current = false;
    setConnectionStatus('connecting');
    void connect();

    const handleOnline = () => {
      if (
        !disposedRef.current &&
        !passwordRequiredRef.current &&
        (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED)
      ) {
        retryCountRef.current = 0;
        void connect();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposedRef.current = true;
      clearTimers();
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, clearTimers]);

  const sendAction = useCallback((action: VirtualClientAction) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setServerError('Connection interrupted — reconnecting...');
      return false;
    }
    setServerError(null);
    ws.send(JSON.stringify(action));
    return true;
  }, []);

  const reconnect = useCallback(() => {
    passwordRequiredRef.current = false;
    retryCountRef.current = 0;
    clearTimers();
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setServerError(null);
    setConnectionStatus('connecting');
    void connect();
  }, [clearTimers, connect]);

  const clearError = useCallback(() => setServerError(null), []);

  return {
    state,
    connectionStatus,
    serverError,
    clearError,
    recentEmotes,
    chatMessages,
    sendAction,
    reconnect,
  };
}
