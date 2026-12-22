import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  detectPushEnvironment,
  enablePushNotifications,
  getCurrentPushSubscription,
  loadNotificationPrefs,
} from '../lib/pushService';

const DISMISS_KEY = 'matchup_push_prompt_dismissed_v1';

export function NotificationPromptBanner() {
  const { user } = useAuth();
  const toast = useToast();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!user?.uid) {
      setVisible(false);
      return;
    }
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') {
        setVisible(false);
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const env = detectPushEnvironment();
    if (
      !env.isSupported ||
      !env.isWorkerConfigured ||
      env.requiresHomeScreenInstall ||
      env.permission !== 'default'
    ) {
      setVisible(false);
      return;
    }

    void getCurrentPushSubscription().then((sub) => {
      if (!cancelled) {
        setVisible(!sub);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  if (!visible || !user) return null;

  function handleDismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  async function handleEnable() {
    if (!user) return;
    setBusy(true);
    try {
      const prefs = await loadNotificationPrefs(user.uid);
      await enablePushNotifications(user, prefs);
      toast.success('Push notifications enabled!');
      setVisible(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not enable notifications.'
      );
      if (detectPushEnvironment().permission === 'denied') {
        setVisible(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-white px-3.5 py-2.5 shadow-2xs dark:border-emerald-800/70 dark:bg-slate-900">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-400">
          <BellRing className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
            Enable push alerts
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            Meet reminders, chat, waitlist &amp; match updates
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEnable()}
          className="min-h-[34px] rounded-xl bg-emerald-600 px-3 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? '...' : 'Enable'}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss notification prompt"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
