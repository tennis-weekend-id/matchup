import type { User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { getMeetStartsAtMs } from './meetStatus';
import type {
  GuestLinkTarget,
  Meet,
  NotificationPreferences,
  PushEventPayload,
  PushMeetScheduleSnapshot,
} from '../types';

const PREFS_STORAGE_PREFIX = 'matchup_notification_prefs_v1_';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  meetReminders: true,
  chatMessages: true,
  rosterAndMeetChanges: true,
  matchUpdates: true,
  newMeets: true,
};

export interface PushEnvironment {
  isSupported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  requiresHomeScreenInstall: boolean;
  permission: NotificationPermission | 'unsupported';
  isWorkerConfigured: boolean;
}

export function getPushWorkerBaseUrl(): string {
  const raw = import.meta.env.VITE_PUSH_WORKER_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

export function getVapidPublicKey(): string {
  const raw = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isPushWorkerConfigured(): boolean {
  return Boolean(getPushWorkerBaseUrl() && getVapidPublicKey());
}

export function detectPushEnvironment(env?: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  hasServiceWorker?: boolean;
  hasPushManager?: boolean;
  hasNotification?: boolean;
  permission?: NotificationPermission;
  workerConfigured?: boolean;
}): PushEnvironment {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';

  const ua = env?.userAgent ?? (hasNavigator ? navigator.userAgent : '');
  const platform = env?.platform ?? (hasNavigator ? navigator.platform : '');
  const maxTouchPoints =
    env?.maxTouchPoints ?? (hasNavigator ? navigator.maxTouchPoints : 0);

  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  const isStandalone =
    env?.standalone ??
    (hasWindow &&
      (window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (hasNavigator &&
          (navigator as Navigator & { standalone?: boolean }).standalone ===
            true)));

  const hasServiceWorker =
    env?.hasServiceWorker ?? (hasNavigator && 'serviceWorker' in navigator);
  const hasPushManager =
    env?.hasPushManager ?? (hasWindow && 'PushManager' in window);
  const hasNotification =
    env?.hasNotification ?? (hasWindow && 'Notification' in window);

  const isSupported = Boolean(
    hasServiceWorker && hasPushManager && hasNotification
  );

  const requiresHomeScreenInstall = isIos && !isStandalone;

  const permission: NotificationPermission | 'unsupported' = hasNotification
    ? env?.permission ?? Notification.permission
    : 'unsupported';

  return {
    isSupported,
    isIos,
    isStandalone,
    requiresHomeScreenInstall,
    permission,
    isWorkerConfigured: env?.workerConfigured ?? isPushWorkerConfigured(),
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function sanitizeNotificationPrefs(
  raw: unknown
): NotificationPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const obj = raw as Partial<Record<keyof NotificationPreferences, unknown>>;
  return {
    meetReminders:
      typeof obj.meetReminders === 'boolean'
        ? obj.meetReminders
        : DEFAULT_NOTIFICATION_PREFS.meetReminders,
    chatMessages:
      typeof obj.chatMessages === 'boolean'
        ? obj.chatMessages
        : DEFAULT_NOTIFICATION_PREFS.chatMessages,
    rosterAndMeetChanges:
      typeof obj.rosterAndMeetChanges === 'boolean'
        ? obj.rosterAndMeetChanges
        : DEFAULT_NOTIFICATION_PREFS.rosterAndMeetChanges,
    matchUpdates:
      typeof obj.matchUpdates === 'boolean'
        ? obj.matchUpdates
        : DEFAULT_NOTIFICATION_PREFS.matchUpdates,
    newMeets:
      typeof obj.newMeets === 'boolean'
        ? obj.newMeets
        : DEFAULT_NOTIFICATION_PREFS.newMeets,
  };
}

function loadLocalPrefs(uid: string): NotificationPreferences {
  if (typeof window === 'undefined' || !uid) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(`${PREFS_STORAGE_PREFIX}${uid}`);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    return sanitizeNotificationPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

function saveLocalPrefs(uid: string, prefs: NotificationPreferences): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${PREFS_STORAGE_PREFIX}${uid}`,
      JSON.stringify(prefs)
    );
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export async function loadNotificationPrefs(
  uid: string
): Promise<NotificationPreferences> {
  const local = loadLocalPrefs(uid);
  if (!db || !uid) return local;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'meta', 'notificationPrefs'));
    if (snap.exists()) {
      const merged = sanitizeNotificationPrefs(snap.data());
      saveLocalPrefs(uid, merged);
      return merged;
    }
  } catch {
    // Keep local prefs if offline or rules unavailable
  }
  return local;
}

export async function saveNotificationPrefs(
  uid: string,
  prefs: NotificationPreferences
): Promise<void> {
  const clean = sanitizeNotificationPrefs(prefs);
  saveLocalPrefs(uid, clean);
  if (!db || !uid) return;
  try {
    await setDoc(
      doc(db, 'users', uid, 'meta', 'notificationPrefs'),
      {
        ...clean,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Local cache already updated
  }
}

async function workerFetch(
  path: string,
  user: User,
  init: RequestInit
): Promise<Response> {
  const baseUrl = getPushWorkerBaseUrl();
  if (!baseUrl) {
    throw new Error('Push notification server is not configured.');
  }
  const idToken = await user.getIdToken();
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(init.headers ?? {}),
    },
  });
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof window === 'undefined' ||
    !('PushManager' in window)
  ) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function enablePushNotifications(
  user: User,
  prefs: NotificationPreferences
): Promise<PushSubscription> {
  const env = detectPushEnvironment();
  if (env.requiresHomeScreenInstall) {
    throw new Error(
      'On iOS, add MatchUp to your Home Screen first (Share → Add to Home Screen) to enable push notifications.'
    );
  }
  if (!env.isSupported) {
    throw new Error('Push notifications are not supported in this browser.');
  }
  if (!env.isWorkerConfigured) {
    throw new Error(
      'Push notification server is not configured yet (missing VITE_PUSH_WORKER_URL / VITE_VAPID_PUBLIC_KEY).'
    );
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission was denied. Enable notifications in your browser or device settings.'
        : 'Notification permission prompt was dismissed.'
    );
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(getVapidPublicKey()),
    });
  }

  const subJson = subscription.toJSON();
  const endpoint = subJson.endpoint;
  const p256dh = subJson.keys?.p256dh;
  const authKey = subJson.keys?.auth;
  if (!endpoint || !p256dh || !authKey) {
    throw new Error('Browser returned an incomplete push subscription.');
  }

  const cleanPrefs = sanitizeNotificationPrefs(prefs);
  const res = await workerFetch('/api/subscriptions', user, {
    method: 'POST',
    body: JSON.stringify({
      endpoint,
      keys: { p256dh, auth: authKey },
      prefs: cleanPrefs,
      userAgent: navigator.userAgent.slice(0, 200),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Failed to register push subscription (${res.status}).`);
  }

  await saveNotificationPrefs(user.uid, cleanPrefs);
  return subscription;
}

export async function disablePushNotifications(user: User): Promise<void> {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return;

  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => {});

  if (isPushWorkerConfigured()) {
    await workerFetch('/api/subscriptions', user, {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  }
}

export async function syncNotificationPrefsToWorker(
  user: User,
  prefs: NotificationPreferences
): Promise<void> {
  const cleanPrefs = sanitizeNotificationPrefs(prefs);
  await saveNotificationPrefs(user.uid, cleanPrefs);
  if (!isPushWorkerConfigured()) return;

  const res = await workerFetch('/api/subscriptions/prefs', user, {
    method: 'PATCH',
    body: JSON.stringify({ prefs: cleanPrefs }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(
      text || `Failed to sync notification preferences (${res.status}).`
    );
  }
}

export async function sendTestPushNotification(user: User): Promise<{
  sent: number;
}> {
  const res = await workerFetch('/api/test', user, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Failed to send test notification (${res.status}).`);
  }
  const data = (await res.json().catch(() => ({ sent: 0 }))) as {
    sent?: number;
  };
  return { sent: data.sent ?? 0 };
}

/**
 * Resolves a list of participant/player IDs (which may include walk-in guest IDs)
 * into unique registered Firebase user UIDs suitable for push delivery.
 */
export function resolveNotificationRecipientUids(
  ids: Iterable<string | null | undefined>,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>,
  excludeUid?: string | null
): string[] {
  const resolved = new Set<string>();
  for (const raw of ids) {
    if (!raw) continue;
    const id = raw.trim();
    if (!id) continue;
    const linked = guestLinks?.get(id)?.userId;
    const targetUid = linked || (id.startsWith('guest:') ? '' : id);
    if (!targetUid) continue;
    if (excludeUid && targetUid === excludeUid) continue;
    resolved.add(targetUid);
  }
  return Array.from(resolved);
}

export function buildPushMeetSnapshot(
  meet: Pick<
    Meet,
    | 'id'
    | 'title'
    | 'clubName'
    | 'sport'
    | 'date'
    | 'startHour'
    | 'durationHours'
    | 'startsAtMs'
    | 'status'
    | 'hostId'
    | 'coHostIds'
    | 'participants'
    | 'participantUids'
  >,
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>
): PushMeetScheduleSnapshot {
  const rawParticipantIds = [
    meet.hostId,
    ...(meet.coHostIds ?? []),
    ...(meet.participantUids ?? []),
    ...(meet.participants ?? []).map((p) => p.id),
  ];

  return {
    meetId: meet.id,
    title: meet.title,
    clubName: meet.clubName,
    sport: meet.sport,
    date: meet.date,
    startHour: meet.startHour,
    durationHours: meet.durationHours,
    startsAtMs: getMeetStartsAtMs(meet),
    status: meet.status,
    hostId: meet.hostId,
    participantUids: resolveNotificationRecipientUids(
      rawParticipantIds,
      guestLinks
    ),
  };
}

/**
 * Fire-and-forget notification event dispatch to the Cloudflare Push Worker.
 * Silently no-ops when the push worker is not configured, user is offline, or unauthenticated.
 */
export async function notifyPushEvent(
  event: PushEventPayload,
  userOverride?: User | null
): Promise<void> {
  if (!getPushWorkerBaseUrl()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const currentUser = userOverride ?? auth?.currentUser ?? null;
  if (!currentUser) return;

  try {
    await workerFetch('/api/events', currentUser, {
      method: 'POST',
      body: JSON.stringify(event),
    });
  } catch {
    // Never interrupt core app flows if push dispatch fails
  }
}

export function syncAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count).catch(() => {});
    } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported badge API errors
  }
}
