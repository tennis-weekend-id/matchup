import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  DEFAULT_NOTIFICATION_PREFS,
  detectPushEnvironment,
  disablePushNotifications,
  enablePushNotifications,
  getCurrentPushSubscription,
  loadNotificationPrefs,
  sendTestPushNotification,
  syncNotificationPrefsToWorker,
} from '../lib/pushService';
import type { NotificationPreferences } from '../types';

const PREF_ITEMS: Array<{
  key: keyof NotificationPreferences;
  label: string;
  description: string;
}> = [
  {
    key: 'meetReminders',
    label: 'Meet Reminders',
    description: 'Alerts 24 hours & 1 hour before your joined meets',
  },
  {
    key: 'chatMessages',
    label: 'Meet Chat',
    description: 'New messages & photos in meets you joined or host',
  },
  {
    key: 'rosterAndMeetChanges',
    label: 'Roster & Meet Changes',
    description: 'Waitlist promotions, schedule/venue edits, and cancellations',
  },
  {
    key: 'matchUpdates',
    label: 'Match Updates',
    description: 'When your match starts on court, finishes, or is up next',
  },
  {
    key: 'newMeets',
    label: 'New Club Meets',
    description: 'When a host publishes a new upcoming session',
  },
];

export function NotificationSettingsCard({
  onShowInstallGuide,
}: {
  onShowInstallGuide?: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [env, setEnv] = useState(() => detectPushEnvironment());
  const [subscribed, setSubscribed] = useState(false);
  const [loadingSub, setLoadingSub] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFS
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setEnv(detectPushEnvironment());
    if (!user?.uid) {
      setLoadingSub(false);
      return;
    }

    void Promise.all([
      loadNotificationPrefs(user.uid),
      getCurrentPushSubscription(),
    ])
      .then(([loadedPrefs, sub]) => {
        if (cancelled) return;
        setPrefs(loadedPrefs);
        setSubscribed(Boolean(sub));
        setEnv(detectPushEnvironment());
      })
      .finally(() => {
        if (!cancelled) setLoadingSub(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  async function handleToggleSubscription() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      if (subscribed) {
        await disablePushNotifications(user);
        setSubscribed(false);
        toast.info('Push notifications disabled on this device');
      } else {
        await enablePushNotifications(user, prefs);
        setSubscribed(true);
        toast.success('Push notifications enabled on this device');
      }
      setEnv(detectPushEnvironment());
    } catch (err) {
      setEnv(detectPushEnvironment());
      setError(
        err instanceof Error ? err.message : 'Unable to update push settings.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePref(key: keyof NotificationPreferences) {
    if (!user) return;
    const nextPrefs: NotificationPreferences = {
      ...prefs,
      [key]: !prefs[key],
    };
    setPrefs(nextPrefs);
    setError(null);
    try {
      await syncNotificationPrefsToWorker(user, nextPrefs);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Saved locally, but could not sync preference to push server.'
      );
    }
  }

  async function handleSendTest() {
    if (!user) return;
    setTesting(true);
    setError(null);
    try {
      const { sent } = await sendTestPushNotification(user);
      if (sent > 0) {
        toast.success('Test notification sent!');
      } else {
        toast.info(
          'No active subscription found on server — try re-enabling notifications.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to send test notification.'
      );
    } finally {
      setTesting(false);
    }
  }

  const statusBadge = subscribed
    ? {
        label: 'Active',
        className:
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
      }
    : env.requiresHomeScreenInstall
    ? {
        label: 'Install PWA',
        className:
          'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
      }
    : env.permission === 'denied'
    ? {
        label: 'Blocked',
        className:
          'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
      }
    : !env.isWorkerConfigured
    ? {
        label: 'Setup needed',
        className:
          'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
      }
    : {
        label: 'Off',
        className:
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
          <Bell className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Push Notifications
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusBadge.className}`}
        >
          {statusBadge.label}
        </span>
      </div>

      {env.requiresHomeScreenInstall ? (
        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200">
          <p className="font-semibold">
            iOS requires MatchUp to be opened from your Home Screen shortcut for
            push notifications.
          </p>
          <p className="text-[11px] text-sky-800 dark:text-sky-300">
            In Safari, tap <strong>Share → Add to Home Screen</strong>, then
            reopen MatchUp from the Home Screen icon to enable alerts.
          </p>
          {onShowInstallGuide && (
            <button
              type="button"
              onClick={onShowInstallGuide}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[11px] font-bold text-white hover:bg-sky-700"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Show Install Steps
            </button>
          )}
        </div>
      ) : !env.isSupported ? (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          This browser does not support Web Push notifications. You can still
          use <strong>Add to Calendar (.ics)</strong> for 1-hour device
          reminders.
        </p>
      ) : !env.isWorkerConfigured ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          Push server is not configured on this deployment yet. Deploy{' '}
          <code className="font-mono text-[11px]">workers/push-worker</code> and
          set <code className="font-mono text-[11px]">VITE_PUSH_WORKER_URL</code>{' '}
          + <code className="font-mono text-[11px]">VITE_VAPID_PUBLIC_KEY</code>.
        </p>
      ) : (
        <>
          {env.permission === 'denied' && !subscribed && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
              Notifications are currently blocked for this site. Re-enable them
              in your device <strong>Settings → Notifications → MatchUp</strong>{' '}
              (iOS) or Chrome <strong>Site Settings → Notifications</strong>{' '}
              (Android), then tap Enable below.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || loadingSub}
              onClick={() => void handleToggleSubscription()}
              className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition disabled:opacity-60 ${
                subscribed
                  ? 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {subscribed ? (
                <>
                  <BellOff className="h-4 w-4" />
                  {busy ? 'Disabling...' : 'Disable on This Device'}
                </>
              ) : (
                <>
                  <BellRing className="h-4 w-4" />
                  {busy ? 'Enabling...' : 'Enable Push Notifications'}
                </>
              )}
            </button>

            {subscribed && (
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleSendTest()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
              >
                <Send className="h-3.5 w-3.5" />
                {testing ? 'Sending...' : 'Test'}
              </button>
            )}
          </div>

          {subscribed && (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Subscribed — alerts will arrive even when MatchUp is closed.
            </p>
          )}
        </>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Per-category notification preferences */}
      <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1 dark:divide-slate-800 dark:border-slate-800">
        {PREF_ITEMS.map((item) => {
          const checked = prefs[item.key];
          return (
            <label
              key={item.key}
              className="flex cursor-pointer items-center justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {item.description}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={item.label}
                onClick={() => void handleTogglePref(item.key)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                  checked
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
                    checked ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </label>
          );
        })}
      </div>
    </section>
  );
}
