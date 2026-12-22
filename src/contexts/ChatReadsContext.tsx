import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAppData } from './AppDataContext';
import { useAuth } from './AuthContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import {
  hasUnreadChat,
  markMeetChatRead,
  mergeChatReadMaps,
  subscribeChatReads,
} from '../lib/chatService';
import { hasUserJoinedMeet, isMeetPast } from '../lib/meetHistory';
import {
  promoteMeetToLiveIfUpcoming,
  refreshMeetsFromServer,
  subscribeMeets,
} from '../lib/meetService';
import { syncAppBadge } from '../lib/pushService';
import { setSyncRefreshHandler, setSyncStatus } from '../lib/syncStatus';
import {
  getEffectiveMeetStatus,
  getMeetStartsAtMs,
} from '../lib/meetStatus';
import type { Meet } from '../types';

interface ChatReadsContextValue {
  meets: Meet[];
  meetsLoading: boolean;
  meetsError: string | null;
  meetsFromCache: boolean;
  meetsPendingWrites: boolean;
  refreshMeets: () => Promise<void>;
  chatReads: Record<string, number>;
  unreadActiveCount: number;
  unreadHistoryCount: number;
  isMeetUnread: (meet: Pick<Meet, 'id' | 'lastMessageAt' | 'lastMessageSenderId'>) => boolean;
  markRead: (meetId: string, atMs?: number) => Promise<void>;
}

const ChatReadsContext = createContext<ChatReadsContextValue | null>(null);

export function ChatReadsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { guests } = useAppData();
  const [meets, setMeets] = useState<Meet[]>([]);
  const [meetsLoading, setMeetsLoading] = useState(true);
  const [meetsError, setMeetsError] = useState<string | null>(null);
  const [meetsFromCache, setMeetsFromCache] = useState(false);
  const [meetsPendingWrites, setMeetsPendingWrites] = useState(false);
  const [chatReads, setChatReads] = useState<Record<string, number>>({});
  const nowMs = useCurrentTimeMs(meets);
  const autoLiveAttemptedRef = useRef<Set<string>>(new Set());

  const linkedGuestIds = useMemo(() => {
    if (!user?.uid) return new Set<string>();
    return new Set(
      guests.filter((g) => g.linkedUserId === user.uid).map((g) => g.id)
    );
  }, [guests, user?.uid]);

  useEffect(() => {
    // Only auto-promote meets after a server-confirmed snapshot so stale local
    // cache ('upcoming') can never overwrite a meet that was completed elsewhere.
    if (!user?.uid || meetsFromCache) return;
    for (const meet of meets) {
      if (meet.hostId !== user.uid || meet.status !== 'upcoming') continue;
      if (getEffectiveMeetStatus(meet, nowMs) !== 'live') continue;

      const syncKey = `${meet.id}:${getMeetStartsAtMs(meet)}`;
      if (autoLiveAttemptedRef.current.has(syncKey)) continue;

      autoLiveAttemptedRef.current.add(syncKey);
      void promoteMeetToLiveIfUpcoming(meet.id).catch(() => {
        // Keep client-side effective status as 'live' even if offline or transient error
      });
    }
  }, [meets, meetsFromCache, nowMs, user?.uid]);

  useEffect(() => {
    if (!user) {
      setMeets([]);
      setMeetsLoading(false);
      setMeetsFromCache(false);
      setMeetsPendingWrites(false);
      setSyncStatus({ fromCache: false, hasPendingWrites: false });
      setChatReads({});
      return;
    }

    setMeetsLoading(true);
    const unsubMeets = subscribeMeets(
      (list, meta) => {
        setMeets(list);
        setMeetsFromCache(meta.fromCache);
        setMeetsPendingWrites(meta.hasPendingWrites);
        setSyncStatus({
          fromCache: meta.fromCache,
          hasPendingWrites: meta.hasPendingWrites,
        });
        setMeetsLoading(false);
        setMeetsError(null);
      },
      (err) => {
        setMeetsError(err.message);
        setMeetsLoading(false);
      }
    );

    const unsubReads = subscribeChatReads(user.uid, (reads) => {
      setChatReads((prev) => mergeChatReadMaps(prev, reads));
    });

    return () => {
      unsubMeets();
      unsubReads();
    };
  }, [user?.uid]);

  const refreshMeets = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const fresh = await refreshMeetsFromServer();
      setMeets(fresh);
      setMeetsFromCache(false);
      setSyncStatus({ fromCache: false, hasPendingWrites: meetsPendingWrites });
      setMeetsError(null);
    } catch {
      // Keep current cached state if server refresh fails while offline
    }
  }, [user?.uid, meetsPendingWrites]);

  useEffect(() => {
    setSyncRefreshHandler(user?.uid ? refreshMeets : null);
    return () => setSyncRefreshHandler(null);
  }, [user?.uid, refreshMeets]);

  useEffect(() => {
    if (!user?.uid) return;
    const handleResume = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void refreshMeets();
      }
    };
    const handleOnline = () => {
      void refreshMeets();
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleOnline);
    };
  }, [user?.uid, refreshMeets]);

  const isMeetUnread = useCallback(
    (meet: Pick<Meet, 'id' | 'lastMessageAt' | 'lastMessageSenderId'>) => {
      if (!user) return false;
      return hasUnreadChat(meet, user.uid, chatReads[meet.id]);
    },
    [user, chatReads]
  );

  const markRead = useCallback(
    async (meetId: string, atMs?: number) => {
      if (!user || !meetId) return;
      const targetTs = atMs ?? Date.now();
      const existing = chatReads[meetId] ?? 0;
      if (existing >= targetTs && existing > 0) return;

      const safeTs = Math.max(targetTs, Date.now());
      setChatReads((prev) =>
        mergeChatReadMaps(prev, {
          [meetId]: safeTs,
        })
      );
      await markMeetChatRead(user.uid, meetId, targetTs, existing);
    },
    [user, chatReads]
  );

  const { unreadActiveCount, unreadHistoryCount } = useMemo(() => {
    if (!user) return { unreadActiveCount: 0, unreadHistoryCount: 0 };
    let activeCount = 0;
    let historyCount = 0;

    for (const meet of meets) {
      const joinedMeet = hasUserJoinedMeet(meet, user.uid, linkedGuestIds);
      const involved =
        meet.hostId === user.uid ||
        Boolean(meet.coHostIds?.includes(user.uid)) ||
        joinedMeet;
      if (!involved) continue;
      if (!hasUnreadChat(meet, user.uid, chatReads[meet.id])) continue;

      if (isMeetPast(meet, nowMs) && joinedMeet) {
        historyCount += 1;
      } else {
        activeCount += 1;
      }
    }

    return {
      unreadActiveCount: activeCount,
      unreadHistoryCount: historyCount,
    };
  }, [meets, user, chatReads, nowMs, linkedGuestIds]);

  useEffect(() => {
    syncAppBadge(unreadActiveCount + unreadHistoryCount);
  }, [unreadActiveCount, unreadHistoryCount]);

  return (
    <ChatReadsContext
      value={{
        meets,
        meetsLoading,
        meetsError,
        meetsFromCache,
        meetsPendingWrites,
        refreshMeets,
        chatReads,
        unreadActiveCount,
        unreadHistoryCount,
        isMeetUnread,
        markRead,
      }}
    >
      {children}
    </ChatReadsContext>
  );
}

export function useChatReads(): ChatReadsContextValue {
  const ctx = useContext(ChatReadsContext);
  if (!ctx) {
    throw new Error('useChatReads must be used inside a ChatReadsProvider');
  }
  return ctx;
}
