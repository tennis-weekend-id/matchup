import { useEffect, useState } from 'react';
import { getNextStatusTransitionDelayMs } from '../lib/meetStatus';
import type { Meet } from '../types';

/**
 * Tracks the current epoch time (ms), refreshing at the next upcoming meet start
 * boundary (or minute tick) and immediately when the tab/PWA regains focus.
 */
export function useCurrentTimeMs(
  meets: Array<
    Pick<Meet, 'status' | 'startsAtMs'> &
      Partial<Pick<Meet, 'date' | 'startHour' | 'courtBookings'>>
  > = []
): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const syncNow = () => {
      setNowMs(Date.now());
    };

    const delayMs = getNextStatusTransitionDelayMs(meets, nowMs);
    const timer = window.setTimeout(syncNow, delayMs);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [meets, nowMs]);

  return nowMs;
}
